// fix-loop33: loop-play33's non-design findings on the walletless demo (BREAK-1's button: web-frontier-demo-travelers).
//   BREAK-3  a castle host pushed out: the notice has its number, at once (the page's own recompute of the record)
//   BREAK-4  the viewer's own clashes are read again after a reload; other nations' fights at home are not "(you)"
//   BREAK-6  nearby destinations nearest first by the road, unreachable last; a tent's number on the march card
//   LP32     the goal card under the page's notices; the first-village welcome after Play again
// Keyless: the keyless viewer, the world's own records, nothing is signed, no key is derived.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { kernel } from '../screens/kernel.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { fromBase64 } from '../../permutation-server/web/sdk/bytes.mjs';
import { hostParts } from '../../permutation-server/web/frontier/faddr.mjs';
import { mountOwnClash, recomputedFighters, toldByFates } from '../../permutation-server/web/frontier/map/ownclash.mjs';
import { nearestFirst } from '../../permutation-server/web/frontier/hud/firstbattle.mjs';
import { ownFought, foughtRecords, startClashKeep } from '../demo/src/clashkeep.mjs';
import { forgetHomeNotes } from '../demo/src/freshstart.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';

afterEach(() => setLang('ja'));
const K = kernel();
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const tick = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

// the demo's world, an idle player, 90 turns: the AI nations fight for the castles (the page's createLive options, boot.mjs)
let made = null;
async function played() {
  if (made) return made;
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true, goal: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen(); real += 4_000; live.clock();
  assert.equal(live.testPlay.join(2).ok, true);
  real += 6_000;
  for (let i = 0; i < 90; i++) { real += 12_000; live.clock(); }
  const report = c => live.herald(`/h/clash/${c.p},${c.q}/${c.bell}`, new URL(`http://x/h/clash/${c.p},${c.q}/${c.bell}`))?.body ?? null;
  const all = foughtRecords(live.records(-1)).map(c => { const r = report(c); return { ...c, report: r, inputs: decode('ClashInputs', fromBase64(r.inputs_b64)), before: decode('Province', fromBase64(r.province_before_b64)) }; });
  return (made = { live, report, all });
}
/** A clash in which a resident was beaten off its tile (it does not stay), and that resident's village as "the viewer's". */
function pushedOut(all) {
  for (const c of all) {
    const f = recomputedFighters(K, c.report, c.bell)?.find(x => !x.arrival && x.engaged && x.fate !== 'Stays');
    if (!f) continue;
    const h = hostParts(f.id), e = c.before.entries.find(x => String(x.id) === f.id);
    if (h && e && !(h.p === c.p && h.q === c.q)) return { c, f, e, holding: { p: h.p, q: h.q, site: h.site } };
  }
  return null;
}

test('BREAK-3 the page\'s own recompute names every fighter of the sample world\'s records, held to the record\'s digest', async () => {
  const { all } = await played();
  assert.ok(all.length >= 5, `${all.length} fought clashes`);
  for (const c of all) {
    const f = recomputedFighters(K, c.report, c.bell);
    assert.ok(f?.length, `${c.p},${c.q} t${c.bell}`);
    for (const a of c.inputs.arrivals.filter(x => x.present === 1)) assert.equal(f.find(x => x.arrival && x.id === String(a.hostId))?.troops, a.troopsAfter, 'an arrival\'s troops as the record wrote them');
  }
  const c = all[0];
  assert.equal(recomputedFighters(K, { ...c.report, outcomeDigest: '00'.repeat(32) }, c.bell), null, 'another digest: nothing is said');
  assert.equal(recomputedFighters(null, c.report, c.bell), null, 'no kernel');
  assert.equal(recomputedFighters(K, { ...c.report, province_before_b64: null }, c.bell), null);
  assert.equal(recomputedFighters(K, { ...c.report, seed: 'xx' }, c.bell), null);
});

test('BREAK-3 a host pushed out of a province the page no longer reads: told at the first look, with its loss (EN + JA)', async () => {
  const { all } = await played(), x = pushedOut(all);
  assert.ok(x, 'a resident was pushed out of another province in 90 turns');
  const { c, f, e, holding } = x, lost = Math.floor(e.troops / 1000) - Math.floor(f.troops / 1000);
  assert.ok(lost > 0);
  assert.equal(toldByFates({ holdings: [holding] }, { ...c, fighters: recomputedFighters(K, c.report, c.bell) }), true);
  assert.equal(toldByFates({ holdings: [holding] }, { ...c, fighters: [] }), false);
  for (const l of ['ja', 'en']) {
    setLang(l);
    let waits = 0;
    // (the province as the page last read it: BEFORE the turn — it is not read again once no own host is there)
    const fs = { mode: 'play', citizen: { faction: e.faction }, holdings: [holding], marches: [], nowBell: c.bell + 1, chronicle: [], feed: [], ownClashes: [], kernel: K, ui: { battleFx: 'off' }, provinces: new Map([[`${c.p},${c.q}`, { province: c.before }]]) };
    const m = mountOwnClash({ state: () => fs, bus: { on: () => () => {}, emit() {} }, clash: async () => ({ ok: true, report: c.report, inputs: c.inputs }), later: () => { waits++; }, redraw() {} });
    m.sync();
    fs.chronicle = [{ seq: '1', record: { name: 'CLASH', p: c.p, q: c.q, bell: c.bell, engagements: 1 } }];
    m.sync(); await tick();
    assert.equal(waits, 0, 'no waiting for a province that will not be read (it was 20 × 1.5 s)');
    assert.equal(fs.feed.length, 1);
    const n = lost.toLocaleString('en-US');
    assert.ok(fs.feed[0].text.includes(l === 'en' ? `${n} troops lost` : `${n} 兵を失いました`), fs.feed[0].text);
    assert.doesNotMatch(fs.feed[0].text, /season|シーズン/i);
    assert.deepEqual(fs.ownClashes.map(y => [y.p, y.q, y.bell]), [[c.p, c.q, c.bell]]);
    m.off();
  }
});

test('BREAK-4 who fought: the pushed-out host\'s village yes, a village with nobody there no', async () => {
  const { all } = await played(), { c, e, holding } = pushedOut(all);
  const fighters = recomputedFighters(K, c.report, c.bell);
  assert.deepEqual(ownFought([holding], { ...c, fighters }), { own: true, tile: e.tile });
  assert.equal(ownFought([holding], { ...c, fighters: null }).own, true, 'without the outcome: a foe on its tile');
  assert.deepEqual(ownFought([{ p: 9, q: 9, site: 0 }], { ...c, fighters }), { own: false, tile: null });
  // a village standing in the province, on no fought tile, with nobody of it engaged
  const tiles = new Set(c.inputs.arrivals.filter(a => a.present === 1).map(a => a.tile));
  const quiet = c.before.sites.findIndex((t, j) => !tiles.has(t) && !c.before.entries.some(x => { const h = hostParts(x.id); return h && h.p === c.p && h.q === c.q && h.site === j; }) && !c.inputs.arrivals.some(a => { if (a.present !== 1) return false; const h = hostParts(a.hostId); return h.p === c.p && h.q === c.q && h.site === j; }));
  assert.ok(quiet >= 0);
  assert.equal(ownFought([{ p: c.p, q: c.q, site: quiet }], { ...c, fighters }).own, false, 'other nations\' fight in the village\'s province');
});

test('BREAK-4 after a reload the list of clash reports is read again from the world; later clashes come by their own notice', async () => {
  const { live, report, all } = await played(), { holding } = pushedOut(all);
  const want = all.filter(c => ownFought([holding], { ...c, fighters: recomputedFighters(K, c.report, c.bell) }).own).map(c => `${c.p},${c.q},${c.bell}`);
  assert.ok(want.length >= 1 && want.length < all.length);
  const FS = { citizen: { faction: 0 }, holdings: [holding], kernel: K, ownClashes: [] };
  let drawn = 0;
  const k = startClashKeep({ FS, invalidate: () => { drawn++; }, demo: { world: async () => live }, read: async (p, q, bell) => report({ p, q, bell }), timer: () => {} });
  await tick(400);
  assert.deepEqual(FS.ownClashes.map(c => `${c.p},${c.q},${c.bell}`).sort(), [...want].sort().slice(-24).sort());
  assert.ok(FS.ownClashes.every((c, i, a) => !i || a[i - 1].bell >= c.bell), 'newest first');
  assert.deepEqual([...FS.clashNotOwn].sort(), all.map(c => `${c.p},${c.q},${c.bell}`).filter(x => !want.includes(x)).sort());
  assert.ok(drawn >= 1);
  // nothing is put in a second time, and a clash of this visit is not put in here
  FS.ownClashes = [];
  await k.look(); await tick(20);
  assert.deepEqual(FS.ownClashes, []);
  const app = src('../../permutation-server/web/frontier/app.mjs');
  assert.match(app, /own\.some\(o => o\.p === c\.p && o\.q === c\.q\) && !FS\.clashNotOwn\?\.has\?\.\(`\$\{c\.p\},\$\{c\.q\},\$\{c\.bell\}`\)\) add\(c\);/);
  assert.match(src('../demo/src/page-app.mjs'), /startClashKeep\(\{ FS: fstate\.FS, invalidate: fstate\.invalidate \}\)/);
});

test('BREAK-6 nearby destinations: nearest first by the road, no route last, not known by the straight distance', () => {
  const from = { p: 0, q: 0, tile: 30 }, d = (id, p, q) => ({ id, p, q, tile: 30 });
  const list = [d('none', 1, 0), d('far', 2, 0), d('near', 0, 1), d('round', -1, 0)];
  const road = { none: { ok: false, code: 'NoPath' }, far: { ok: true, route: { dirs: Array(18), secs: 900 } }, near: { ok: true, route: { dirs: Array(9), secs: 500 } }, round: { ok: true, route: { dirs: Array(25), secs: 1500 } } };
  const ids = (l, f, o) => nearestFirst(from, l, f, o).map(x => x.id);
  assert.deepEqual(ids(list, x => road[x.id]), ['near', 'far', 'round', 'none']);
  assert.deepEqual(ids(list, x => (x.id === 'near' ? { ok: false, code: 'Path' } : road[x.id])).slice(-2).sort(), ['near', 'none'], 'too long a road is no route too');
  assert.equal(ids(list, x => (x.id === 'none' ? { ok: false, code: 'PlannerBudget' } : road[x.id])).at(-1), 'round', 'a spent budget is not "no route"');
  assert.equal(ids(list, null).at(-1), 'far', 'no rules module: the straight distance');
  let asked = 0, t = 0;
  ids(list, x => { asked++; return road[x.id]; }, { budget: 10, now: () => (t += 6) });
  assert.ok(asked < list.length, 'the time is bounded');
  assert.deepEqual(nearestFirst(from, [], () => null), []);
  const ctl = src('../../permutation-server/web/frontier/controller.mjs');
  // (demo-design-batch: the route question is named routeOf, as the demo's flag castles are sorted by it too)
  // (launch-lane3 2026-12-25: the same question, its answer kept: it orders the list here, then cuts it — web-frontier-nearby-reachable.test.mjs)
  assert.match(ctl, /const r = planRoute\(FS\.kernel, \{ from, to, unit: c\.host\.unit, seeds, blocked, closed: closedPlaceOf\(FS\) \}\);/);
  assert.match(ctl, /const routeOf = k \? ask : null;\s+\/\/ \(fix-loop33[^\n]*\n\s+c\.quick = nearestFirst\(from, c\.quick, routeOf\);/);
});

test('BREAK-6 the march card says a camp\'s troops where the demo\'s tent shows them (EN for it, never "season")', () => {
  const card = src('../../permutation-server/web/frontier/hud/marchcard.mjs');
  assert.match(card, /const campSeen = c\.dest && sight < 3 && FS\.campTents\?\.get \?/);
  assert.match(card, /campSeen > 0 \? \{ residents: \[\], garrison: 0, camp: campSeen, keep: 0, total: campSeen \}/);
  const ja = '野営地の兵は地図のテントのとおりです。ほかの軍勢がいるかどうかは、ここからはわかりません。';
  assert.ok(card.includes(ja)); assert.ok(EN[ja]); assert.doesNotMatch(EN[ja], /season/i);
  assert.match(src('../demo/src/camphud.mjs'), /FS\.campTents = new Map\(last\.map\(c => \[`\$\{c\.p\},\$\{c\.q\}`, \{ tile: c\.tile, troops: Number\(c\.troops\) \}\]\)\);/);
});

test('LP32 BREAK-9 a fresh world forgets the welcomed village; a resumed save keeps it', () => {
  const store = o => { const s = { ...o }; Object.defineProperty(s, 'removeItem', { value: k => { delete s[k]; }, enumerable: false }); return s; };
  for (const restore of ['none', 'old', 'corrupt', 'failed', undefined]) { const s = store({ 'wylls-home:v1:a': '1', 'wylls-home:v1:b': '1', 'ps-lang': 'en' }); assert.equal(forgetHomeNotes(s, restore), 2); assert.deepEqual(Object.keys(s), ['ps-lang']); }
  const s = store({ 'wylls-home:v1:a': '1' });
  assert.equal(forgetHomeNotes(s, 'resume'), 0); assert.deepEqual(Object.keys(s), ['wylls-home:v1:a']);
  assert.equal(forgetHomeNotes(null, 'none'), 0);
  const app = src('../demo/src/page-app.mjs');
  assert.ok(app.indexOf("import './freshstart.mjs';") > 0 && app.indexOf("import './freshstart.mjs';") < app.indexOf("frontier/app.mjs';"), 'before the page reads the note');
});

test('LP32 BREAK-10 the goal card is in the page\'s <main>, under its notices and the turn\'s banner', () => {
  const hud = src('../demo/src/goalhud.mjs');
  assert.match(hud, /\(doc\.getElementById\('frontier'\) \?\? doc\.body\)\.appendChild\(card\);/);
  const z = Number(/#demo-goal\{[^}]*z-index:(\d+)/.exec(hud)[1]), css = src('../../permutation-server/web/frontier/frontier.css');
  const of = sel => Number(new RegExp(`\\n${sel} \\{[^}]*z-index: (\\d+)`).exec(css)[1]);
  assert.match(src('../demo/src/travelhud.mjs'), /body\[data-doc="wide"\] #demo-trav-list\{visibility:hidden\}/, 'LP32 BREAK-7: not over a report\'s dimmed page');
  for (const sel of ['\\.feed', '\\.bell-toll', '\\.panel', '\\.hand']) assert.ok(z < of(sel), `${sel} ${of(sel)} > ${z}`);
});
