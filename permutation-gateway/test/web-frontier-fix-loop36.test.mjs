// fix-loop36: loop-play36's non-design findings in the walletless demo (reports/loop-play36.md).
//   BREAK-2  the chronicle said 「進軍の結果：0」: the demo world writes TRANSIT_SETTLED outcomes from 0, the program from 1
//   nit-1    the guide's build step said "a Farm and a Lumber camp" and was done after one building
//   nit-2    the village drawer's Form count began at 100, not the reserve
//   nit-3    the phone March card's castle list had no distance and was in nation order
//   nit-4    "A host arrived in Province x,y. Nobody fought" every turn, never whose host
//   nit-5    3 castles held long, ~3 turns with no word before the result
//   nit-6    the demo's notification settings said keep / 砦 for its flag castles
//   nit-8    the phone drawer's title band let the scrolled card's title show through
// Every test here fails on main 00274c320.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang, L } from '../../permutation-server/web/lang.mjs';

const read = rel => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
afterEach(() => { setLang('ja'); delete globalThis.__wyllsDemo; });

// ------------------------------------------------------------------ BREAK-2
async function demoWorldEvents(turns = 20, nation = 2) {
  const W = await import('../screens/world.mjs');
  const { createLive } = await import('../screens/liveworld.mjs');
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: () => real, goal: true, camps: true, travelers: true });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4000);
  assert.equal(live.testPlay.join(nation).ok, true);
  for (let k = 0; k < turns; k++) step(12_000);
  const r = live.herald('/h/events', new URL('http://demo/h/events?after=0'));
  return (typeof r.body === 'string' ? JSON.parse(r.body) : r.body ?? r).events;
}

test('BREAK-2: on the demo page a TRANSIT_SETTLED outcome is read as the program\'s code (1 Stays …), and the chronicle names it', async () => {
  const { decodePage, TRANSIT_OUTCOMES } = await import('../../permutation-server/web/frontier/flog.mjs');
  const { lineOf } = await import('../../permutation-server/web/frontier/screens/chronicle.mjs');
  const events = await demoWorldEvents();
  const settled = () => decodePage(events).records.map(x => x.record).filter(r => r.name === 'TRANSIT_SETTLED');
  // the world as it is (its bundle hash is the save's world id: it is not changed): outcomes from 0
  const raw = settled();
  assert.ok(raw.length > 0, 'the demo world settles marches in 20 turns');
  assert.ok(raw.some(r => r.outcome === 0), 'the world writes Stays as 0');
  // the demo page (its world on globalThis.__wyllsDemo): every outcome is a program code 1–8
  globalThis.__wyllsDemo = { config: {} };
  const read1 = settled();
  assert.deepEqual(read1.map(r => r.outcome), raw.map(r => r.outcome + 1));
  assert.ok(read1.every(r => TRANSIT_OUTCOMES[r.outcome - 1]), 'main: outcome 0 had no name ("March result: 0")');
  setLang('ja');
  for (const r of read1) assert.doesNotMatch(String(lineOf(r)), /進軍の結果：\d/);
  assert.equal(String(lineOf(read1.find(r => r.outcome === 1))), '進軍の結果：戦場に残った');
  setLang('en');
  assert.doesNotMatch(String(lineOf(read1.find(r => r.outcome === 1))), /March result: \d|[぀-ヿ]/);
});

test('BREAK-2: off the demo page nothing is shifted; the demo world still writes from 0 (if it is ever fixed, drop the page\'s shift)', async () => {
  const { decodeRecord, demoTransitOutcome } = await import('../../permutation-server/web/frontier/flog.mjs');
  const events = await demoWorldEvents(12);
  const rec = events.map(e => decodeRecord(e.body_b64)).find(r => r?.name === 'TRANSIT_SETTLED');
  assert.ok(rec);
  assert.ok(rec.outcome >= 0 && rec.outcome <= 7);
  assert.deepEqual([0, 1, 7, 8, 255, null].map(demoTransitOutcome), [1, 2, 8, 8, 255, null]);
  // the pin: the world's table and its settle line (screens/rules.mjs, screens/liveworld.mjs) are the 0-based ones read here
  const R = await import('../screens/rules.mjs');
  assert.deepEqual([R.OUTCOME.STAYS, R.OUTCOME.BAD_SEAL], [0, 7]);
  assert.match(read('permutation-gateway/screens/liveworld.mjs'), /outcome = rec\.fate - 1; troops = rec\.troopsAfter;/);
});

// ------------------------------------------------------------------ nit-1
test('nit-1: the build step asks for the first building (a Farm or a Lumber camp), as its check counts one', async () => {
  const src = read('permutation-server/web/frontier/screens/onboarding.mjs');
  assert.match(src, /build: \(\) => L`「村」で最初の建物（農場か伐採場）を建てます。`,/);
  assert.doesNotMatch(src, /農場と伐採場を建てます/);
  setLang('en');
  assert.equal(L`「村」で最初の建物（農場か伐採場）を建てます。`, 'On the Village tab, put up your first building: a Farm or a Lumber camp.');
  const { hasBuilt } = await import('../../permutation-server/web/frontier/onboarding.mjs');
  // (the check: one finished building is enough — unchanged)
  assert.equal(hasBuilt({ queue: [{ kind: 1, doneAt: 5 }], production: [], tier: 0 }, 10), true);
  for (const doc of ['docs/frontier/PLAY-DEMO.md', 'docs/frontier/PLAY-DEMO.ja.md']) assert.doesNotMatch(read(doc), /Farm and a Lumber camp|農場と伐採場を建てます/);
});

// ------------------------------------------------------------------ nit-2
test('nit-2: the drawer\'s Form count starts at the whole reserve of the kind (100–30,000); a typed count is kept', async () => {
  const { musterShown } = await import('../../permutation-server/web/frontier/screens/holding.mjs');
  const FS = {};
  assert.equal(musterShown(FS, null, [{ unit: 0, troops: 500 }]).troops, 500, 'main: 100 — "Form" after "Train 500" made a host of 100');
  assert.equal(musterShown(FS, null, [{ unit: 0, troops: 45_000 }]).troops, 30_000);
  assert.deepEqual([musterShown(FS, null, [{ unit: 0, troops: 60 }]).troops, musterShown(FS, null, [{ unit: 0, troops: 60 }]).short], [100, 60]);
  assert.equal(musterShown(FS, null, []).troops, 100);
});

// ------------------------------------------------------------------ nit-3
test('nit-3: the phone March card lists the castles nearest first, each with its distance in tiles', async () => {
  const PL = await import('../demo/src/phonelayout.mjs');
  const { tileHex, hexDistance } = await import('../../permutation-server/web/frontier/fgeo.mjs');
  const castles = [{ nation: 0, p: 2, q: -2, tile: 0 }, { nation: 1, p: 0, q: 2, tile: 0 }, { nation: 4, p: -2, q: 0, tile: 0 }];
  const from = { p: -1, q: 0, tile: 0 };
  const sorted = PL.castlesByDistance(castles, from);
  const d = c => { const a = tileHex(from.p, from.q, from.tile), b = tileHex(c.p, c.q, c.tile); return hexDistance(a.q, a.r, b.q, b.r); };
  assert.deepEqual(sorted.map(c => c.away), castles.map(d).sort((a, b) => a - b));
  assert.equal(sorted[0].nation, 4, 'main: Aster first (nation order), the farthest here');
  setLang('en');
  // (demo-phone-layout2, Q-LP36-1 a: folded by default — `open` true shows the rows)
  const html = PL.castlesHtml(castles, '77', from, true);
  assert.match(html, /<li data-castle="4" data-away="\d+"><span>[^<]+<small class="dpl-away"> · \d+ tiles away<\/small><\/span>/);
  assert.ok(html.indexOf('data-castle="4"') < html.indexOf('data-castle="0"'));
  setLang('ja');
  assert.match(PL.castlesHtml(castles, '77', from, true), / · \d+ マス先</);
  // without the host's place: nation order and no distance, as before
  assert.doesNotMatch(PL.castlesHtml(castles, '77', null, true), /dpl-away/);
  // the host's place from the page's provinces
  const FS = { provinces: new Map([['-1,0', { province: { p: -1, q: 0, entries: [null, { id: 77n, state: 1, tile: 12 }] } }]]) };
  assert.deepEqual(PL.hostPlace(FS, '77'), { p: -1, q: 0, tile: 12 });
  assert.equal(PL.hostPlace(FS, '78'), null);
  // (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-2 (a): "Phone march card: list 2–3 nearest camps first (with "N defending"),
  //  marker last." — the list is marchListHtml now: camps, this castle list with the same host place, the marker)
  const plSrc = read('permutation-gateway/demo/src/phonelayout.mjs');
  assert.match(plSrc, /const html = marchListHtml\(\{ camps: st\.camps, castles: st\.castles, marker: st\.marker, host, from: hostPlace\(PAGE_FS, host\), open: st\.castlesOpen \}\);/);
  // (phone-play-b, owner Q-LP87-4 (a): the camp rows come from the phone-play chunk, phoneplay.mjs — none until it has come)
  assert.match(plSrc, /return \(play \? play\.campsHtml\(play\.campRows\(camps, from\), host\) : ''\) \+ castlesHtml\(castles, host, from, open\) \+ markerHtml\(marker, host, from\);/);
});

// ------------------------------------------------------------------ nit-4
test('nit-4: a host that arrived where nobody fought is told with its nation, and a host that already stood in the province is not told again', async () => {
  const FEED = await import('../../permutation-server/web/frontier/hud/feed.mjs');
  setLang('ja');
  const zero = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0 };
  const clash = bell => ({ record: { name: 'CLASH', p: -2, q: 2, bell, engagements: 0, fates: { ...zero, 0: 1 } } });
  const prov = entries => new Map([['-2,2', { province: { p: -2, q: 2, entries } }]]);
  const ember = (tile, fromBell) => ({ id: 610881n, faction: 4, state: 1, tile, fromBell });
  const base = { nowBell: 49, chain: { now: () => 0 }, holdings: [{ p: -2, q: 2, site: 3, state: 1, tier: 0, queue: [] }], incoming: [], chronicle: [], marches: [], provinces: prov([]) };
  const s0 = FEED.snapshot(base);
  // the Ember host arrives at bell 49 (stands from 50)
  const s1 = FEED.snapshot({ ...base, nowBell: 50, chronicle: [clash(49)], provinces: prov([ember(43, 50)]) });
  const told = FEED.diffFeed(s0, s1);
  assert.equal(told.length, 1);
  assert.equal(told[0].text, '州 -2,2にエンバーの軍勢が着きました。戦いはありませんでした（ターン 49）', 'main: 「州 -2,2に軍勢が着きました…」, whose host unsaid');
  setLang('en');
  assert.equal(FEED.diffFeed(s0, s1)[0].text, 'A host of Ember arrived in Province -2,2. Nobody fought (turn 49)');
  setLang('ja');
  // the same host moves to another tile of the province at bell 53: not news (main: told again, each turn)
  const s2 = FEED.snapshot({ ...base, nowBell: 54, chronicle: [clash(49), clash(53)], provinces: prov([ember(28, 54)]) }, 0, s1);
  assert.deepEqual(FEED.diffFeed(s1, s2), []);
  // a new host of another nation is
  const s3 = FEED.snapshot({ ...base, nowBell: 58, chronicle: [clash(49), clash(53), clash(57)], provinces: prov([ember(28, 54), { id: 105409n, faction: 3, state: 1, tile: 28, fromBell: 58 }]) }, 0, s2);
  const n3 = FEED.diffFeed(s2, s3);
  assert.equal(n3.length, 1);
  assert.match(n3[0].text, /^州 -2,2に[^の]+の軍勢が着きました。戦いはありませんでした（ターン 57）$/);
  assert.doesNotMatch(n3[0].text, /エンバー/);
  // with no entries read: the line of before
  const bare = FEED.diffFeed(FEED.snapshot({ ...base, provinces: new Map() }), FEED.snapshot({ ...base, nowBell: 50, chronicle: [clash(49)], provinces: new Map() }));
  assert.equal(bare[0].text, '州 -2,2に軍勢が着きました。戦いはありませんでした（ターン 49）');
});

// ------------------------------------------------------------------ nit-5
test('nit-5: with the castles the need asks for all held long and no result yet, the goal card says the victory is being confirmed', async () => {
  const { cardModel, TEXT } = await import('../demo/src/goalhud.mjs');
  const castle = (nation, from) => ({ nation, p: nation, q: 0, tile: 0, holder: 2, since: from });
  const g = (turn, result = null) => ({ posted: 40, player: 2, need: 3, turn, result, rules: { holdBells: 20 }, castles: [0, 1, 3].map(n => castle(n, 90)),
    progress: [{ nation: 2, captured: 3, capturedLong: turn >= 114 ? 3 : 2, reachAt: 114, castles: [0, 1, 3].map(n => ({ p: n, q: 0, tile: 0, from: 94, longAt: n === 3 ? 114 : 100 })) }], nextWave: null, waveTroops: 0, late: false, turnSecs: 12 });
  assert.equal(cardModel(g(113)).confirming, false);
  assert.equal(cardModel(g(115)).confirming, true, 'main: no word from turn 114 (3 ✓) to the result at 117');
  assert.equal(cardModel(g(117, { state: 'won', bell: 114, nations: [2] })).confirming, false);
  assert.match(TEXT.en.confirming(3), /^All 3 held long ✓ Victory is being confirmed/);
  assert.match(TEXT.ja.confirming(3), /^3つとも守り切りました ✓ 勝利を確かめています/);
  const s = read('permutation-gateway/demo/src/goalhud.mjs');
  // (fix-rwp, owner Q-RWP-4 (a): the line and the pill also say when the result comes — m.confirmIn, goalhud.mjs confirmIn)
  assert.match(s, /\$\{m\.confirming \? `<p class="dg-me dg-confirming" role="status">\$\{esc\(t\.confirming\(m\.need, m\.confirmIn\)\)\}<\/p>` : ''\}/);
  assert.match(s, /esc\(m\.confirming \? t\.pillConfirming\(m\.need, m\.confirmIn\) : t\.pill\(m\.capturedLong, m\.need\)\)/);
});

// ------------------------------------------------------------------ nit-6
test('nit-6: the demo\'s notification settings say flag castle, the other pages keep / 砦', async () => {
  const N = await import('../../permutation-server/web/frontier/hud/notify.mjs');
  setLang('ja');
  assert.match(N.KIND_LABEL.attacked(true), /旗の城への攻撃/);
  assert.equal(N.KIND_LABEL.keepHeld(true), '旗の城を取り終えたとき');
  assert.match(N.KIND_LABEL.attacked(), /砦への攻撃/);
  setLang('en');
  assert.match(N.KIND_LABEL.attacked(true), /an attack on your flag castle/);
  assert.equal(N.KIND_LABEL.keepHeld(true), 'When a flag castle capture is complete');
  assert.equal(N.KIND_LABEL.keepHeld(), 'When a keep capture is complete');
  assert.match(L`これからの予定 ${2} 件（軍勢の出陣・進軍の到着・報告・旗の城）。ファイルをカレンダーのアプリに読み込んでください。時刻は目安です。予定が変わったら、もう一度書き出して読み込むと同じ予定が動きます。`, /^2 upcoming timers \(host ready, march arrival, report, flag castle\)/);
  assert.match(L`いまカレンダーに入れる予定はありません（出陣を待つ軍勢・進軍・旗の城の攻防があると出ます）。`, /a flag castle is contested/);
  const app = read('permutation-server/web/frontier/app.mjs');
  assert.match(app, /const castles = !!onboardingCard\.demoGoal\(FS\);/);
  assert.match(app, /\$\{notify\.KIND_LABEL\[k\]\(castles\)\}/);
});

// ------------------------------------------------------------------ nit-8
test('nit-8: the open phone drawer\'s title band is solid to near its foot (the card\'s title no longer shows through)', () => {
  const css = read('permutation-server/web/frontier/frontier.css');
  assert.match(css, /\.panel\[data-drawer="open"\] \.sheet-handle \{ margin-bottom: -14px; background: linear-gradient\(180deg, #19352f 86%, rgba\(25,53,47,0\)\); \}/);
});
