// fix-loop35: the walletless demo.
//   loop-play35 BREAK-1  the player's own capture of a flag castle was told as "Your flag castle is under attack" and
//                        flashed the card (every capture, 5/5 games): only a clash on a castle the player's nation held
//                        BEFORE the clash is an attack; a capture is its own success notice (no flash, no lead).
//   loop-play35 nit-1    two attacks of one look are one sentence, not the lead twice.
//   Q-V347-1 = (b)       (owner r0ze 2026-11-29 21:08) the march card's "nearby destinations" list the camps the host
//                        beats first, and mark the stronger ones "too strong" (EN + JA).
// Keyless: the world is driven by its own test hooks (createLive testPlay), nothing is signed.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as G from '../screens/demogoal.mjs';
import { setLang, L } from '../../permutation-server/web/lang.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { fromBase64 } from '../../permutation-server/web/sdk/bytes.mjs';
import { battleScene } from '../../permutation-server/web/frontier/people/battle.mjs';
import { beatenCampsFirst, campInBounds, demoCampOf, nearestFirst } from '../../permutation-server/web/frontier/hud/firstbattle.mjs';
import { campArrival } from '../../permutation-server/web/frontier/hud/rulebook.mjs';
import { goalAlerts, alertNotice, alertsNotice, castleClashTiles, WARNING, TEXT } from '../demo/src/goalhud.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';

afterEach(() => setLang('ja'));
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const SEASON = /season|シーズン/i;
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const JA = /[぀-ヿ一-鿿]/;

function record({ castles, turn = 100, posted = 40, player = 0 }) {
  const cs = castles.map((c, i) => ({ nation: c.nation ?? i, p: i, q: 1, tile: 7, holder: c.holder, since: c.since ?? 60 }));
  const rules = G.DEMO_GOAL;
  const progress = G.progressOf({ castles: cs.map(c => ({ ...c, holder: c.holder ?? 255 })), bell: turn, postedBell: posted, rules });
  return { v: 1, kind: 'demo-goal', rules: { ...rules }, need: 3, turn, turnSecs: 12, posted, player, castles: cs, progress, nextWave: turn + 4, waveTroops: 200, late: false, leader: 2, result: null };
}
const own = (h = {}, since = {}) => [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, holder: h[n] === undefined ? n : h[n], since: since[n] ?? 40 }));

test('BREAK-1 a capture is not an attack: the clash that took the castle (since = its bell) tells "You took", no warning', () => {
  const before = record({ castles: own(), turn: 66 });
  // Aster (0) takes Borealis's castle (1) in the clash of bell 67: the record after it says Aster holds it since 67
  const after = record({ castles: own({ 1: 0 }, { 1: 67 }), turn: 68 });
  const a = goalAlerts(before, after, [{ p: 1, q: 1, tile: 7, bell: 67 }]);
  assert.deepEqual(a.map(x => x.kind), ['captured'], 'the capture only');
  assert.equal(a[0].bell, 67); assert.equal(WARNING(a[0]), false);
  // told a look late (the clash record read after the holder changed: D-verify-pr346-5): still not an attack
  assert.deepEqual(goalAlerts(after, { ...after, turn: 69 }, [{ p: 1, q: 1, tile: 7, bell: 67 }]), []);
  // a real attack on the same castle later (held since 67, fought at 75): told
  const att = goalAlerts(after, { ...after, turn: 76 }, [{ p: 1, q: 1, tile: 7, bell: 75 }]);
  assert.deepEqual(att.map(x => [x.kind, x.castle.nation, x.bell]), [['attacked', 1, 75]]);
  assert.equal(WARNING(att[0]), true);
  // the own nation's castle a rival held, taken back: 'retaken'
  const r0 = record({ castles: own({ 0: 2 }, { 0: 50 }), turn: 80 }), r1 = record({ castles: own({}, { 0: 81 }), turn: 82 });
  assert.deepEqual(goalAlerts(r0, r1, [{ p: 0, q: 1, tile: 7, bell: 81 }]).map(x => x.kind), ['retaken']);
  // the words: EN + JA, never "attack", never "season"; no lead (a warning leads on a phone), kind 'goal'
  for (const [x, en, ja] of [[a[0], /^You took Borealis's castle \(turn 67\)\. Hold it for 20 turns and it counts toward your win\.$/, /^ボレアリスの城を奪いました（ターン 67）。20ターン守り続けると、あなたの勝ちに数えます。$/],
    [goalAlerts(r0, r1, [])[0], /^You took back Aster's castle, your nation's castle \(turn 81\)\.$/, /^自分の国の城、アステルの城を取り返しました（ターン 81）。$/]]) {
    setLang('en');
    const n = alertNotice(x);
    assert.match(n.words.en, en); assert.match(n.words.ja, ja);
    assert.doesNotMatch(n.words.en + n.words.ja, /attack|攻められ/);
    assert.doesNotMatch(n.words.en + n.words.ja, SEASON);
    assert.doesNotMatch(n.words.en, JA);
    assert.equal(n.lead, false); assert.equal(n.kind, 'goal'); assert.equal(n.demoGoal, x.kind);
  }
});

test('nit-1 two attacks of one look: one sentence with both castles (EN + JA); other warnings keep their own sentence', () => {
  const g = record({ castles: own({ 1: 0, 2: 0 }), turn: 115 });
  const att = goalAlerts(g, g, [{ p: 1, q: 1, tile: 7, bell: 114 }, { p: 2, q: 1, tile: 7, bell: 114 }]);
  assert.equal(att.length, 2);
  const n = alertsNotice(att);
  // (demo-endgame-notices, Q-LP37-2 (c): each attack says it held — the defenders left only when the page read them)
  assert.equal(n.words.en, "Your flag castles are under attack: Borealis's castle (turn 114: it held), Cinder's castle (turn 114: it held).");
  assert.equal(n.words.ja, 'あなたの旗の城が攻められています：ボレアリスの城（ターン 114、守り切りました）、シンダーの城（ターン 114、守り切りました）。');
  assert.equal((n.words.en.match(/under attack/g) ?? []).length, 1);
  assert.equal(n.lead, true);
  const lost = { key: 'lost:3:115', kind: 'lost', castle: g.castles[3], holder: 4, bell: 115 };
  const m = alertsNotice([...att, lost]);
  assert.match(m.words.en, /^You lost Dunmar's castle to Ember .*Your flag castles are under attack: Borealis's castle \(turn 114: it held\), Cinder's castle \(turn 114: it held\)\.$/);
  assert.equal(alertsNotice([att[0]]).words.en, "Your flag castle is under attack: Borealis's castle (turn 114): it held.", 'one attack: one sentence');
});

test('BREAK-1 the page: warnings flash the card and mark the row, a capture does neither (source pins)', () => {
  const s = src('../demo/src/goalhud.mjs');
  assert.match(s, /c\.holder === g\.player && Number\(c\.since\) < a\.bell\) out\.push\(\{ key: `att:/);
  assert.match(s, /const warns = fresh\.filter\(WARNING\), took = fresh\.filter\(a => !WARNING\(a\)\);/);
  assert.match(s, /for \(const a of warns\) if \(a\.castle\) alertAt\.set\(a\.castle\.nation, Date\.now\(\) \+ FLASH_MS\);/);
  assert.match(s, /if \(warns\.length\) flashUntil = Date\.now\(\) \+ FLASH_MS;/);
});

// the demo's own world, a scripted player who marches on castles: every capture and every attack through goalAlerts
async function world() {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true, goal: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  return { live, step };
}
function attacksOn(live, g, recs) {
  const out = [];
  for (const r of recs) {
    const f = r.fields ?? {}, p = Number(f.p), q = Number(f.q), bell = Number(f.bell);
    if (f.outcome_digest === undefined || !(Number(f.engagements) > 0)) continue;
    for (const c of g.castles.filter(k => k.holder === g.player && k.p === p && k.q === q)) {
      const rep = live.herald(`/h/clash/${p},${q}/${bell}`, new URL(`http://x/h/clash/${p},${q}/${bell}`))?.body;
      if (!rep?.inputs_b64) continue;
      const scene = battleScene({ p, q, bell, inputs: decode('ClashInputs', fromBase64(rep.inputs_b64)), before: rep.province_before_b64 ? decode('Province', fromBase64(rep.province_before_b64)) : null, after: null });
      if (castleClashTiles(scene).includes(c.tile)) out.push({ p, q, tile: c.tile, bell });
    }
  }
  return out;
}

test('BREAK-1 in the demo\'s world, every nation: the player\'s captures are told as captures, never as attacks; real attacks once each', async () => {
  const { game } = await import('../demo/goal-playtest.mjs');
  let all = { captures: 0, attacks: 0 };
  for (const nation of [0, 1, 2, 3, 4, 5]) {
    let prev = null, after = -1, captures = 0, heldClashes = 0;
    const told = new Map(), caps = [];
    const onLook = live => {
      const g = live.goal();
      const recs = live.records(after), first = after === -1;
      if (recs.length) after = recs.at(-1).seq;
      const att = first ? [] : attacksOn(live, g, recs);
      for (const a of att) if (Number(g.castles.find(c => c.p === a.p && c.q === a.q && c.tile === a.tile).since) < a.bell) heldClashes++;
      if (prev) for (const c of g.castles) if (prev.castles.find(x => x.nation === c.nation).holder !== g.player && c.holder === g.player) { captures++; caps.push(`${c.nation}:${c.since}`); }
      for (const a of goalAlerts(prev, g, att)) told.set(a.key, (told.get(a.key) ?? 0) + 1);
      prev = g;
    };
    await game({ nation, strategy: 'normal', turns: 140, seed: 1, onLook });
    const keys = [...told.keys()], took = keys.filter(k => k.startsWith('took:')), attacked = keys.filter(k => k.startsWith('att:'));
    assert.ok(captures >= 1, `${NAMES[nation]}: the scripted player took ${captures} castles`);
    assert.deepEqual(took.map(k => k.slice(5)).sort(), [...caps].sort(), `${NAMES[nation]}: one capture notice per capture`);
    for (const k of caps) assert.ok(!attacked.includes(`att:${k}`), `${NAMES[nation]}: capture ${k} also told as an attack`);
    assert.equal(attacked.length, heldClashes, `${NAMES[nation]}: every clash on a castle held before it is told`);
    all.captures += captures; all.attacks += attacked.length;
  }
  assert.ok(all.attacks >= 6, `real attacks told: ${all.attacks}`);
});

// Q-V347-1 (b): the page's own default village for each nation (read from the page by verify-pr347, logs/homes-pr.json)
const HOMES = [{ p: 1, q: 1, site: 6 }, { p: -1, q: 2, site: 3 }, { p: -2, q: 2, site: 11 }, { p: -1, q: -1, site: 9 }, { p: 0, q: -2, site: 8 }, { p: 2, q: -2, site: 10 }];

async function campsAround(nation) {
  const { live, step } = await world();
  const j = live.testPlay.join(nation, HOMES[nation]);
  assert.equal(j.ok, true, `${NAMES[nation]} join at the page's spot`);
  step(18_000);
  const me = live.summary().me;
  const provinces = new Map();
  const quick = [];
  for (const c of live.camps().camps.filter(c => c.up)) {
    const body = live.herald(`/h/province/${c.p},${c.q}/latest`, new URL(`http://x/h/province/${c.p},${c.q}/latest`))?.body;
    const pr = decode('Province', fromBase64(body.bytes));
    provinces.set(`${c.p},${c.q}`, pr);
    quick.push({ kind: 'camp', p: c.p, q: c.q, tile: c.tile });
  }
  quick.push({ kind: 'holding', p: me.village[0], q: me.village[1], tile: me.tile });
  const from = { p: me.village[0], q: me.village[1], tile: me.tile };
  // the world's camp record, as demo/src/camphud.mjs keeps it for the page (FS.campTents)
  const tents = new Map(live.camps().camps.filter(c => c.up).map(c => [`${c.p},${c.q}`, { tile: c.tile, troops: Number(c.troops) }]));
  return { me, from, provinces, tents, quick: nearestFirst(from, quick.filter(d => d.kind !== 'camp' || campInBounds(from, d)), null) };
}

test('Q-V347-1 (b) every nation at the page\'s default village: the camp the guide\'s 300 beats is listed first, stronger ones "too strong"', async () => {
  let strongerFirstBefore = 0;
  for (const nation of [0, 1, 2, 3, 4, 5]) {
    const { me, from, provinces, quick } = await campsAround(nation);
    const campOf = d => provinces.get(`${d.p},${d.q}`) ?? null;
    for (const rough of [false, true]) {
      const host = { unit: 0, troops: 300, ...from };
      const list = beatenCampsFirst(quick, host, { campOf, rough: () => rough });
      const camps = list.filter(d => d.kind === 'camp');
      const first = camps[0];
      assert.ok(first && !first.strong, `${NAMES[nation]}: a beatable camp first`);
      assert.deepEqual([first.p, first.q], [me.village[0], me.village[1]], `${NAMES[nation]} rough=${rough}: the village's own province camp first (${JSON.stringify(camps.slice(0, 3))})`);
      for (const d of camps) {
        const n = Number(campOf(d).camp.troops), good = campArrival({ unit: 0, troops: 300, campTroops: n, rough }).odds === 'good';
        assert.equal(!!d.strong, !good, `${NAMES[nation]} camp ${d.p},${d.q} (${n}): "too strong" exactly when 300 does not win at the worst roll`);
      }
      // the beaten ones come before every "too strong" one; nothing else moved: same entries, same relative order
      const idx = camps.findIndex(d => d.strong);
      if (idx >= 0) assert.ok(camps.slice(idx).every(d => d.strong));
      assert.equal(list.length, quick.length);
      assert.deepEqual(list.filter(d => d.kind !== 'camp'), quick.filter(d => d.kind !== 'camp'));
    }
    const oldFirst = quick.find(d => d.kind === 'camp');
    if (Number(campOf(oldFirst).camp.troops) > 300) strongerFirstBefore++;
    // the guide's old 200 (main before #347) beats no camp: every camp says "too strong"
    assert.ok(beatenCampsFirst(quick, { unit: 0, troops: 200 }, { campOf, rough: () => false }).filter(d => d.kind === 'camp').every(d => d.strong), `${NAMES[nation]}: 200 beats none`);
    // a scout or no host: unchanged, nothing marked
    assert.deepEqual(beatenCampsFirst(quick, { unit: 6, troops: 300 }, { campOf }), quick);
  }
  assert.ok(strongerFirstBefore >= 2, `without the change a stronger camp came first for ${strongerFirstBefore} of 6 nations (verify-pr347: 3)`);
});

// verify-pr357 F-1: the page's province copy keeps the camp troops from before the world re-sized the camps (700 where the
// world has 500 / 900 / 1,100; never re-read, its gen unchanged). The order and the mark go by the tent (FS.campTents).
const stalePage = (provinces, tents, troops = 700) => ({
  provinces: new Map([...provinces].map(([k, pr]) => [k, { province: { ...pr, camp: { ...pr.camp, troops } } }])), campTents: tents });

test('F-1 a stale page record (700) under a 1,100 tent: an 800 host sees "too strong" (pure)', () => {
  const pr = { camp: { state: 1, tile: 9, troops: 700 }, garrisons: [] };
  const FS = { provinces: new Map([['-1,-1', { province: pr }]]), campTents: new Map([['-1,-1', { tile: 9, troops: 1100 }]]) };
  const d = { kind: 'camp', p: -1, q: -1, tile: 9 };
  const host = { unit: 0, troops: 800 };
  assert.equal(campArrival({ unit: 0, troops: 800, campTroops: 700, rough: false }).odds, 'good', 'the stale 700 would look beaten');
  assert.notEqual(campArrival({ unit: 0, troops: 800, campTroops: 1100, rough: false }).odds, 'good');
  assert.equal(demoCampOf(FS, d).camp.troops, 1100);
  assert.equal(pr.camp.troops, 700, 'the page record is not written');
  const [row] = beatenCampsFirst([d], host, { campOf: x => demoCampOf(FS, x), rough: () => false });
  assert.equal(row.strong, true, 'an 800 host against the 1,100 tent: "too strong"');
  // the other way: a 500 tent under a stale 700 is beaten by 600 (it said "too strong")
  FS.campTents.set('-1,-1', { tile: 9, troops: 500 });
  assert.equal(campArrival({ unit: 0, troops: 600, campTroops: 500, rough: false }).odds, 'good');
  assert.ok(!beatenCampsFirst([d], { unit: 0, troops: 600 }, { campOf: x => demoCampOf(FS, x), rough: () => false })[0].strong);
  // no tent, or a tent on another tile: the province record as it is
  FS.campTents.set('-1,-1', { tile: 4, troops: 1100 });
  assert.equal(demoCampOf(FS, d), pr);
  FS.campTents = undefined;
  assert.equal(demoCampOf(FS, d), pr);
  assert.equal(demoCampOf({ provinces: new Map() }, d), null);
});

test('F-1 in the demo\'s world, every nation: with the page\'s stale 700 records the marks follow the tents (300 and 800 hosts)', async () => {
  let unsafeBefore = 0;
  for (const nation of [0, 1, 2, 3, 4, 5]) {
    const { me, provinces, tents, quick } = await campsAround(nation);
    const FS = stalePage(provinces, tents);
    const campOf = d => demoCampOf(FS, d);
    const stale = d => FS.provinces.get(`${d.p},${d.q}`)?.province ?? null;   // the page's campOf before the fix
    for (const troops of [300, 800]) {
      const host = { unit: 0, troops };
      const list = beatenCampsFirst(quick, host, { campOf, rough: () => false });
      for (const d of list.filter(d => d.kind === 'camp')) {
        const n = tents.get(`${d.p},${d.q}`).troops, good = campArrival({ unit: 0, troops, campTroops: n, rough: false }).odds === 'good';
        assert.equal(!!d.strong, !good, `${NAMES[nation]} ${troops} vs tent ${d.p},${d.q} (${n}): "too strong" exactly when it does not win at the worst roll`);
      }
      const before = beatenCampsFirst(quick, host, { campOf: stale, rough: () => false });
      unsafeBefore += before.filter(d => d.kind === 'camp' && !d.strong && campArrival({ unit: 0, troops, campTroops: tents.get(`${d.p},${d.q}`).troops, rough: false }).odds !== 'good').length;
    }
    // the guide's 300 (#347): the village's own province camp is still first, under the stale records too
    const first = beatenCampsFirst(quick, { unit: 0, troops: 300 }, { campOf, rough: () => true }).find(d => d.kind === 'camp');
    assert.ok(first && !first.strong);
    assert.deepEqual([first.p, first.q], [me.village[0], me.village[1]], `${NAMES[nation]}: own province camp first`);
  }
  assert.ok(unsafeBefore >= 6, `with the page's record a camp the host loses to went unmarked ${unsafeBefore} times (verify-pr357 F-1)`);
});

test('Q-V347-1 (b) wiring: demo only, after the road order, before the castles; the label EN + JA', () => {
  const c = src('../../permutation-server/web/frontier/controller.mjs');
  assert.match(c, /c\.quick = nearestFirst\(from, c\.quick, routeOf\);\s+\/\/ \(fix-loop35[^\n]*\n\s+if \(FS\.sample\?\.demo\) c\.quick = beatenCampsFirst\(c\.quick, c\.host, \{ campOf: d => demoCampOf\(FS, d\), rough: d => roughAt\(FS, d\.p, d\.q, d\.tile\) \}\);\s+\/\/ \(demo-design-batch/);
  const mc = src('../../permutation-server/web/frontier/hud/marchcard.mjs');
  assert.match(mc, /\$\{q\.strong \? html` <span class="tag warn quick-strong">\$\{L`強すぎる`\}<\/span>` : ''\}/);
  assert.equal(EN['強すぎる'], 'too strong');
  setLang('en'); assert.equal(L`強すぎる`, 'too strong');
  setLang('ja'); assert.equal(L`強すぎる`, '強すぎる');
  assert.match(src('../../permutation-server/web/frontier/frontier.css'), /\.quick-dest \.quick-strong \{ background: var\(--err-bg\); color: var\(--err-ink\); \}/);
});

test('BREAK-2 a phone notice that would end under the sheet is lifted UP (over the goal card), never above the top 8 px (source pin)', () => {
  const s = src('../demo/src/phonelayout.mjs');
  assert.match(s, /if \(notices && top \+ mt \+ h > foot\) mt = Math\.max\(8 - top, Math\.floor\(foot - h - top\)\);/);
  assert.doesNotMatch(s, /mt = Math\.max\(0, Math\.floor\(foot - h - top\)\)/, 'the old clamp could only move a notice down');
  // the arithmetic of loop-play35's case: natural top 212, height 102, the sheet's top 280 → lifted 34 px, ends at 280
  const lift = (top, h, foot, mt = 0) => (top + mt + h > foot ? Math.max(8 - top, Math.floor(foot - h - top)) : mt);
  assert.equal(212 + lift(212, 102, 280) + 102, 280);
  assert.equal(lift(212, 102, 364), 0, '390x844: it fits, not moved');
  assert.equal(30 + lift(30, 400, 280), 8, 'never above the top 8 px');
});
