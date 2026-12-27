import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { homeSites, planHomes, homeKey, loadHome, saveHome, homePlaceOf, homeRingsOf, homeAsked, homeFar, farSaid, requestSites, sameHome } from '../../permutation-server/web/frontier/home.mjs';
import { ringProvinces, wedgeOf, homeNation, ringOf, tileHex, hexDistance, TILE_OFFSETS } from '../../permutation-server/web/frontier/fgeo.mjs';
import { hash32 } from '../../permutation-server/web/frontier/fjoin.mjs';
import { MAX_PATH_PROVINCES, MAX_PATH_STEPS } from '../../permutation-server/web/frontier/fcaravan.mjs';
import { FS } from '../../permutation-server/web/frontier/fstate.mjs';
import { useHerald, refresh, refreshHomes, confirmHome, homeSiteTaken, HOME_SITE_TRIES, ACTIONS } from '../../permutation-server/web/frontier/controller.mjs';
import { panelMarkup } from '../../permutation-server/web/frontier/app.mjs';
import { snapshot, diffFeed } from '../../permutation-server/web/frontier/hud/feed.mjs';

const province = (p = 2, q = 0) => ({ p, q, siteCount: 2, sites: [5, 14], siteMirror: [{ state: 0, gen: 0 }, { state: 3, gen: 2 }], ticketCohorts: [] });
const overviews = () => new Map([2, 3, 4].map(ring => [ring, { ring, provinces: ringProvinces(ring).map(p => ({ ...p, sites: [0, 3], owners: [7, 7] })) }]));

test('first home excludes reserved, closed, foreign, occupied and unresolved-ticket land', () => {
  const p = province(), faction = wedgeOf(p.p, p.q);
  assert.equal(homeSites(p, { faction, ringsOpen: 3 }).length, 2);
  assert.deepEqual(homeSites(province(1, 0)), []);
  assert.deepEqual(homeSites(p, { ringsOpen: 2 }), []);
  assert.deepEqual(homeSites(p, { faction: (faction + 1) % 6 }), []);
  p.siteMirror[0].state = 2;
  assert.deepEqual(homeSites(p).map(s => [s.site, s.gen]), [[1, 2]]);
  p.ticketCohorts = [{ filed: 2, settled: 1, bell: 10 }];
  assert.deepEqual(homeSites(p, { nowBell: 33 }), []);
  assert.equal(homeSites(p, { nowBell: 34 }).length, 1);
});

test('home candidates are real places in different nations; joined players stay in their nation', async () => {
  const args = { overviews: overviews(), read: async (p, q) => province(p, q), ringsOpen: 5, seed: 'player' };
  const fresh = await planHomes(args);
  assert.equal(fresh.candidates.length, 3);
  assert.equal(new Set(fresh.candidates.map(s => s.faction)).size, 3);
  for (const s of fresh.candidates) assert.equal(s.faction, wedgeOf(s.p, s.q));
  const joined = await planHomes({ ...args, faction: 4 });
  assert.equal(joined.candidates.length, 3);
  assert.ok(joined.candidates.every(s => s.faction === 4));
});

test('candidate reads are bounded and network failure is distinct from no free land', async () => {
  let calls = 0;
  const unavailable = await planHomes({ overviews: overviews(), read: async () => { calls++; throw new Error('offline'); } });
  assert.equal(unavailable.error, 'Unavailable');
  assert.ok(calls <= 24);
  const full = await planHomes({ overviews: overviews(), read: async (p, q) => ({ ...province(p, q), siteCount: 0 }) });
  assert.equal(full.error, 'NoFreeHome');
});

test('selected home, uncertain submission and grant acknowledgement survive reload per wallet and season', () => {
  const storage = new Map(), sc = { cluster: 'localnet', programId: 'P', seasonId: 71 };
  const key = homeKey(sc, 'A');
  saveHome(storage, key, { selected: { p: 2, q: 0, site: 1 }, pending: { kind: 'PlaceHome', signature: 'sig' }, seen: '2,0,1,0' });
  assert.equal(loadHome(storage, key).pending.signature, 'sig');
  assert.equal(loadHome(storage, key).selected.site, 1);
  assert.equal(loadHome(storage, key).seen, '2,0,1,0');
  assert.equal(loadHome(storage, homeKey(sc, 'B')).pending, null);
  assert.equal(loadHome(storage, homeKey({ ...sc, seasonId: 72 }, 'A')).seen, null);
  storage.set(key, '{broken');
  assert.equal(loadHome(storage, key).selected, null);
});

test('failed player reads retain known ownership and show a recoverable error', async () => {
  const saved = { ...FS }, citizen = { faction: 0 }, holdings = [{ p: 2, q: 0, site: 0 }];
  try {
    Object.assign(FS, { season: { programVersion: 2 }, clock: { genesisTs: 0 }, chain: { now: () => 600 }, wallet: { address: 'A' }, citizen, holdings });
    useHerald({ me: async () => ({ ok: false, code: 'Unavailable' }) });
    await refresh();
    assert.equal(FS.meStatus, 'error');
    assert.equal(FS.citizen, citizen);
    assert.equal(FS.holdings, holdings);
    assert.ok(FS.meError.text);
  } finally { Object.assign(FS, saved); useHerald(null); }
});

test('the first nation choice preserves map inspection while a confirmed home grant takes precedence', () => {
  const base = { ...FS, mode: 'play', playReady: true, titleUp: false, joinShut: false, land: { stage: 'none' }, season: { programVersion: 2 }, tab: 'map', notice: null, practice: null, report: null, compose: null, guideOpen: false, citizen: null, wallet: null, holdings: [], homeChoice: { candidates: [] }, homeGrant: null, selected: null };
  const choice = panelMarkup(base).join('');
  assert.match(choice, /aria-labelledby="join-faction"/);
  assert.equal((choice.match(/data-act="pick-faction"/g) ?? []).length, 6);
  assert.doesNotMatch(choice, /home-choice-title|onboard-title/);
  const selected = { kind: 'tile', p: 2, q: 0, idx: 5 };
  assert.match(panelMarkup({ ...base, selected }).join(''), /aria-labelledby="inspect-title"/);
  const grant = panelMarkup({ ...base, selected, holdings: [{ p: 2, q: 0, site: 0 }], homeGrant: { p: 2, q: 0, site: 0, faction: 0, state: 2, stores: [] } }).join('');
  assert.match(grant, /home-grant/);
  assert.doesNotMatch(grant, /aria-labelledby="inspect-title"|data-act="pick-faction"/);
  assert.match(grant, /data-act="home-begin"/);
});

test('a farm completion names the actual effect, even if Harvest consumed its queue between polls', () => {
  const holding = { p: 2, q: 0, site: 0, state: 2, tier: 0, queue: [{ kind: 1, arg: 0, doneAt: 160 }] };
  const prev = snapshot({ holdings: [holding] }, 159);
  const next = snapshot({ holdings: [{ ...holding, queue: [] }] }, 161);
  const completed = diffFeed(prev, next).filter(x => x.kind === 'build');
  assert.equal(completed.length, 1);
  assert.match(completed[0].text, /農場/);
  assert.doesNotMatch(completed[0].text, /伐採/);
  assert.equal(diffFeed(next, snapshot({ holdings: [{ ...holding, queue: [] }] }, 162)).length, 0);
});

// (fix-loop6, LP6-12) loop-play6: 2 of 3 `--two` worlds put the two people of one nation in opposite provinces, so a
// caravan could not reach. The TEST-ONLY contest pair now shares one order of places (its Season), every other player
// keeps its own (players spread out); the places and the placing rules are unchanged.
test('LP6-12: a local contest pair of one nation is offered the same province first; other players keep their own order', async () => {
  const { homeSeed } = await import('../../permutation-server/web/frontier/controller.mjs');
  const SEASON_ADDR = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
  const a = { wallet: { address: 'AAAAwallet' } }, b = { wallet: { address: 'BBBBwallet' } };
  assert.equal(homeSeed(a, null), 'AAAAwallet'); assert.equal(homeSeed(a, { seasonAddress: SEASON_ADDR }), 'AAAAwallet', 'local play, not a pair: its own');
  const first = { pair: 'first', seasonAddress: SEASON_ADDR }, second = { pair: 'second', seasonAddress: SEASON_ADDR };
  assert.equal(homeSeed(a, first), homeSeed(b, second)); assert.equal(homeSeed(a, first), `pair:${SEASON_ADDR}`);
  const faction = 3, plan = seed => planHomes({ overviews: overviews(), read: async (p, q) => province(p, q), ringsOpen: 5, seed: `${seed}|0`, faction });
  const [pa, pb] = [await plan(homeSeed(a, first)), await plan(homeSeed(b, second))];
  assert.deepEqual([pa.candidates[0].p, pa.candidates[0].q], [pb.candidates[0].p, pb.candidates[0].q], 'the same province first');
  // by their own wallets, the two would most likely have been offered different provinces (the loop-play6 case)
  const own = [];
  for (const w of ['AAAAwallet', 'BBBBwallet', 'CCCCwallet', 'DDDDwallet']) { const c = (await plan(w)).candidates[0]; own.push(`${c.p},${c.q}`); }
  assert.ok(new Set(own).size > 1, `wallet seeds spread the players: ${own}`);
  const src = (await import('node:fs')).readFileSync(new URL('../../permutation-server/web/frontier/flocalplay.mjs', import.meta.url), 'utf8');
  assert.match(src, /const playedAs = launcher && state\.pairRole \? Object\.freeze\(\{ \.\.\.playedAi, pair: state\.pairRole \}\) : playedAi;/);
});

// (fix-loop6, LP6-11) B-8's real cause: a press made before the candidates were read started a forced reading, the next
// press superseded it, and the first press ended silently — 3–4 real presses in the ×60 wide picker. A press waiting
// for the reading now marks the button busy, and a press meanwhile adds nothing.
test('LP6-11: a press waiting for the candidates makes the button busy, and a second press neither restarts the reading nor ends the first', () => {
  const src = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
  const c = src('controller.mjs'), j = src('screens/join.mjs');
  // (fix-loop8, LP8-2: a press whose context moved during the wait is made again by itself — pressAgain — or said)
  const body = c.slice(c.indexOf('export async function confirmHome() {'), c.indexOf("if (contextSeq !== pressed) return pressAgain('context');", c.indexOf('export async function confirmHome() {')));
  assert.match(body, /if \(FS\.homeConfirmWait\) return;/, 'a press while one waits adds nothing');
  assert.match(body, /FS\.homeConfirmWait = true; invalidate\('panel'\);/);
  assert.match(body, /FS\.homeChoice\?\.loading && FS\.homeChoice\.faction === faction && Date\.now\(\) < until/, 'a reading under way for this nation is waited for');
  assert.match(body, /\} finally \{ FS\.homeConfirmWait = false; invalidate\('panel'\); \}/);
  assert.ok(body.indexOf('if (FS.homeConfirmWait) return;') < body.indexOf('await refreshHomes({ force: true })'));
  assert.equal(j.split('|| !!FS.homeConfirmWait;').length - 1, 2, 'both join screens show the wait as busy (「村を準備しています…」, the button disabled)');
});

// (verify-pr130, LP6-12) Live (`--coexist --demo --two`): the shared order gave both people the very same SITE, and the
// second PlaceHome was refused TicketState (Custom 45) — one of the two had no village at all. The pair now shares the
// province but not the site: the first role takes the first site, the second the next one, in provinces with room for both.
test('LP6-12 (verify-pr130): the contest pair is offered one province but two different sites; nobody else is affected', async () => {
  const { homeSeed, homePairRole } = await import('../../permutation-server/web/frontier/controller.mjs');
  const SEASON_ADDR = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin';
  const first = { pair: 'first', seasonAddress: SEASON_ADDR }, second = { pair: 'second', seasonAddress: SEASON_ADDR };
  assert.equal(homePairRole(first), 'first'); assert.equal(homePairRole(second), 'second');
  assert.equal(homePairRole(null), null); assert.equal(homePairRole({ seasonAddress: SEASON_ADDR }), null); assert.equal(homePairRole({ pair: 'first' }), null);
  const seed = `${homeSeed({ wallet: { address: 'A' } }, first)}|0`, faction = 3;
  const plan = (pair, prov = province) => planHomes({ overviews: overviews(), read: async (p, q) => prov(p, q), ringsOpen: 5, seed, faction, pair });
  const [pa, pb] = [await plan('first'), await plan('second')];
  assert.ok(pa.candidates.length > 0);
  const at = c => `${c.p},${c.q}`;
  assert.equal(at(pa.candidates[0]), at(pb.candidates[0]), 'the same province first');
  assert.notEqual(pa.candidates[0].site, pb.candidates[0].site, 'never the same site (the second PlaceHome would be refused TicketState)');
  // once one of the two has placed (its site taken), the other's choice in that province is still a different, free site
  const taken = pa.candidates[0];
  const after = (p, q) => { const v = province(p, q); if (`${p},${q}` === at(taken)) { v.siteCount = 3; v.sites = [5, 14, 30]; v.siteMirror = [{ state: 0, gen: 0 }, { state: 3, gen: 2 }, { state: 0, gen: 0 }]; v.siteMirror[taken.site] = { state: 1, gen: 1 }; } return v; };
  const pb2 = await plan('second', after);
  assert.equal(at(pb2.candidates[0]), at(taken)); assert.notEqual(pb2.candidates[0].site, taken.site);
  // a province with room for only one is not offered to the pair (it would put them apart or on one site)
  const one = (p, q) => ({ ...province(p, q), siteCount: 1, sites: [5], siteMirror: [{ state: 0, gen: 0 }] });
  assert.equal((await plan('first', one)).candidates.length, 0); assert.equal((await plan('second', one)).candidates.length, 0);
  assert.equal((await plan(null, one)).candidates.length > 0, true, 'everyone else still takes a one-site province');
  const c = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
  assert.match(c, /seed: `\$\{homeSeed\(\)\}\|\$\{old\.rotation \?\? 0\}`, rotation: old\.rotation \?\? 0, pair: homePairRole\(\),/);
});

// (fix-loop8, LP8-2 — loop-play8: 「ダンマールで始める」 pressed while 「土地の候補を読み込んでいます…」 showed; nothing for 5
//  minutes, a second press needed. The press now never ends silently: it is made again by itself, or the card says why.)
test('LP8-2: a press whose wait ends in another context, or with no candidate read, is queued again (same viewer, world, nation; no Citizen) or said', () => {
  const src = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
  const c = src('controller.mjs'), j = src('screens/join.mjs');
  const at = c.indexOf('export async function confirmHome() {'), body = c.slice(at, c.indexOf("pending('placing');", at));
  assert.match(c, /export const HOME_CONFIRM_AGAIN = 2;/);
  assert.ok(body.indexOf('const again = homeAgainNext ? homeAgainLeft : (homeAgainLeft = HOME_CONFIRM_AGAIN); homeAgainNext = false;') < body.indexOf('if (!instantHomeEnabled(FS.season) || FS.homeChoice?.busy) return;'), 'the budget is taken before any early return');
  assert.ok(body.includes("if (again > 0 && (viewerKey() ?? null) === viewer0 && providerWorld() === world0 && !FS.citizen && wantedHomeFaction() === faction) { homeAgainLeft = again - 1; homeAgainNext = true; return confirmHome(); }"));
  assert.ok(body.includes("if (!FS.citizen && (viewerKey() ?? null) === viewer0) { FS.homeDropped = { faction, why }; invalidate('panel'); }"), 'another wallet is never told, never joined');
  assert.ok(body.includes("if (contextSeq !== pressed) return pressAgain('context');"));
  assert.ok(body.includes("else if (!FS.homeChoice?.selected) return FS.homeChoice?.error ? undefined : pressAgain('unread');"), 'an error on the card speaks for itself');
  assert.equal((body.match(/if \(contextSeq !== pressed\) return;/g) ?? []).length, 0, 'no silent end after the wait');
  assert.ok(j.includes('data-home-dropped="${FS.homeDropped.why ?? \'context\'}"'));
  assert.match(j, /土地の候補を読み終えられなかったので、さきほどの「始める」は取り消しました（何も送っていません）。もう一度押してください。/);
  assert.match(j, /読み込みの間に世界か鍵の状態が変わったので、さきほどの「始める」は取り消しました（何も送っていません）。もう一度押してください。/);
  assert.match(c, /FS\.homeChoice = null;\n  FS\.homeDropped = null;/, 'another viewer starts without the note');
});

// ---------------------------------------------------------------- (launch-lane3, 2026-12-27) the first places on the rim of a wide devnet season
// The season's ring 128 as keeper A opens it (frontier-node keeper rings.rs `rim_plan`, seven Provinces in the middle of each side),
// the nations by the mixed placement, twelve places a Province with a neutral town on one of them, as the herald packs it (a
// town reads as a free place in the overview: herald overview.rs). In memory: no network, no key.
const RIM = [62, 63, 64, 65, 66, 67, 68].flatMap(i => [[-128, i], [128, -i], [i, 128 - i], [-i, i - 128], [i - 2, -128], [2 - i, 128]]).map(([p, q]) => ({ p, q })), TOWN = 6;
const at = x => `${x.p},${x.q}`, NATIONS = [0, 1, 2, 3, 4, 5], NOW = 40;
/** `villages`: how many of its free places a Province's own nation holds, or which; `asked`: its undecided requests; `more`: Provinces open beside the 42; `unread`: those the herald does not answer for; `town`: where the neutral town stands. */
function rimWorld(genesis, { villages = {}, asked = {}, more = [], unread = [], town = TOWN } = {}) {
  const season = { layoutVersion: 2, programVersion: 4, genesisSeed: genesis, conquestParams: { placement: 2, heartlandMaxRing: 3, rMaxCeiling: 128 } }, FS = { season, devnetWide: true };
  const place = homePlaceOf(FS), heart = [2, 3].flatMap(ring => ringProvinces(ring)), lands = [...heart, ...RIM, ...more];
  const states = x => { const own = homeNation(x.p, x.q, place), held = villages[at(x)] ?? 0; let left = held; return Array.from({ length: 12 }, (_, s) => (s === town && ringOf(x.p, x.q) === 128 ? { state: 5, gen: 0 } : (Array.isArray(held) ? held.includes(s) : left-- > 0) ? { state: 1, gen: 0, faction: own } : { state: 0, gen: 0 })); };
  FS.overviews = new Map([2, 3, 128].map(ring => [ring, { ring, provinces: lands.filter(x => ringOf(x.p, x.q) === ring).map(x => ({ p: x.p, q: x.q, sites: states(x).map(m => (m.state === 1 ? 1 : 0)), owners: states(x).map(m => (m.state === 1 ? m.faction : 7)) })) }]));
  const read = async (p, q) => (unread.includes(`${p},${q}`) ? null : { p, q, siteCount: 12, sites: Array.from({ length: 12 }, (_, s) => 5 * s), siteMirror: states({ p, q }), nSitesUsed: villages[`${p},${q}`]?.length ?? villages[`${p},${q}`] ?? 0,
    ticketCohorts: [{ bell: NOW, filed: asked[`${p},${q}`] ?? 0, settled: 0 }, { bell: NOW - 5, filed: 2, settled: 2 }] });
  return { FS, place, read, plan: (faction, who = 'somebody', more = {}) => planHomes({ overviews: FS.overviews, faction, nowBell: NOW, place, ringsOpen: homeRingsOf(FS, 129), seed: `${who}|0`, read, ...more }) };
}
/** One seed for each of the six ways the nations can lie along the ring. */
const SEEDS = NATIONS.map(n => { for (let i = 1; i < 255; i++) { const g = new Uint8Array(32).fill(i); if (homeNation(-128, 62, { placement: 2, heartlandMaxRing: 3, genesisSeed: g }) === n) return g; } throw new Error('no such seed'); });

test('the rim: a nation\'s first place is what it always was, and the next ones lie in the same Province, beside the other nations', async () => {
  for (const g of SEEDS) {
    const w = rimWorld(g), firsts = [];
    for (const f of NATIONS) {
      // (the first of the nation's Provinces by P, then Q, and of its places the first in the person's own order)
      const home = RIM.filter(x => homeNation(x.p, x.q, w.place) === f).sort((a, b) => a.p - b.p || a.q - b.q)[0], mine = `me ${f}|0`;
      const sites = [...Array(12).keys()].filter(s => s !== TOWN).sort((a, b) => hash32(`${mine}|${at(home)},${a}`) - hash32(`${mine}|${at(home)},${b}`));
      const got = await w.plan(f, `me ${f}`);
      assert.deepEqual(got.candidates.map(c => [at(c), c.site, c.faction]), sites.slice(0, 3).map(s => [at(home), s, f]));
      assert.equal(got.error, null); assert.equal(got.reads, 1);
      firsts.push(home);
    }
    for (const x of firsts) assert.ok(firsts.every(y => ringOf(x.p - y.p, x.q - y.q) <= 5), 'the six lie side by side');
    // before a nation is chosen: one place in each Province read, as ever
    assert.equal(new Set((await w.plan(null)).candidates.map(at)).size, 3);
  }
});

test('the rim: a Province with an undecided request stays open to its nation, up to as many requests as it has places; nowhere else', async () => {
  const w = rimWorld(SEEDS[0]), [first] = (await w.plan(1)).candidates, home = at(first);
  for (const n of [1, 5, 10]) assert.deepEqual((await rimWorld(SEEDS[0], { asked: { [home]: n } }).plan(1)).candidates.map(at), [home, home, home], `${n} asked for`);
  assert.notEqual(at((await rimWorld(SEEDS[0], { asked: { [home]: 11 } }).plan(1)).candidates[0]), home, 'eleven requests for eleven places');
  assert.notEqual(at((await rimWorld(SEEDS[0], { asked: { [home]: 3 }, villages: { [home]: 8 } }).plan(1)).candidates[0]), home, 'three for the last three');
  const pv = await rimWorld(SEEDS[0], { asked: { [home]: 2 } }).read(first.p, first.q);
  assert.equal(homeAsked(pv, NOW), 2); assert.equal(homeAsked(pv, NOW + 23), 2); assert.equal(homeAsked(pv, NOW + 24), 0, 'let go after 24 turns'); assert.equal(homeAsked(null, NOW), 0);
  assert.equal(homeSites(pv, { faction: 1, nowBell: NOW, place: w.place }).length, 11);
  // (all eight of its records hold a turn nobody has decided: the program could count no further request there)
  assert.deepEqual(homeSites({ ...pv, ticketCohorts: Array.from({ length: 8 }, (_, i) => ({ bell: NOW - 1 - i, filed: 1, settled: 0 })) }, { faction: 1, nowBell: NOW, place: w.place }), []);
  // the heartland, and the rim of a local wide world: closed while a request is undecided, as before
  assert.deepEqual(homeSites({ ...pv, p: 2, q: 0 }, { nowBell: NOW, place: w.place }), []);
  assert.deepEqual(homeSites({ ...pv, siteMirror: pv.siteMirror.map((m, i) => (i ? m : { state: 1, gen: 0, faction: 1 })) }, { nowBell: NOW, place: { ...w.place, anyOpen: undefined } }), []);
});

test('the rim: a near Province that cannot be read is no reason to offer a far one', async () => {
  const g = SEEDS[2], w = rimWorld(g), home = at((await w.plan(4)).candidates[0]), r = await rimWorld(g, { unread: [home] }).plan(4);
  assert.deepEqual([r.candidates, r.error, r.reads], [[], 'Unavailable', 1]);
});

test('the rim: of a side its middle comes first; a local wide world keeps its own order', async () => {
  for (const g of SEEDS) for (const f of NATIONS) {
    const w = rimWorld(g), extra = Array.from({ length: 50 }, (_, i) => ({ p: -128, q: 3 + i })).filter(x => homeNation(x.p, x.q, w.place) === f);
    assert.deepEqual((await rimWorld(g, { more: extra }).plan(f)).candidates, (await w.plan(f)).candidates);
    // the ring goes before it: with every middle one of the nation full, the rest of the rim, and only then the heartland
    const mine = RIM.filter(x => homeNation(x.p, x.q, w.place) === f).sort((a, b) => a.p - b.p || a.q - b.q), full = Object.fromEntries(mine.map(x => [at(x), 11]));
    assert.equal(at((await rimWorld(g, { more: extra, villages: full }).plan(f)).candidates[0]), at(extra[0]));
    const [inner] = (await rimWorld(g, { villages: full }).plan(f)).candidates; assert.ok(ringOf(inner.p, inner.q) <= 3);
    // (there a Province has to be held already: the least P, then the least Q, one place in each)
    const local = rimWorld(g, { more: extra, villages: { [at(extra[0])]: 1, [at(mine[0])]: 1 } });
    assert.deepEqual((await local.plan(f, 'me', { place: { ...w.place, anyOpen: undefined } })).candidates.slice(0, 2).map(at), [extra[0], mine[0]].map(at));
  }
});

test('homeFar: a place from which no march reaches anybody, once the near Province is full; not where a village or another nation\'s first place is in reach', async () => {
  let alone = 0;
  for (const g of SEEDS) for (const f of NATIONS) {
    const w = rimWorld(g), near = (await w.plan(f)).candidates, home = at(near[0]);
    assert.ok(near.every(c => !homeFar(w.FS, c)), 'the first places, before anybody lives there');
    const full = rimWorld(g, { villages: { [home]: 11 } }), next = await full.plan(f), c = next.candidates[0], far = homeFar(full.FS, c);
    assert.notEqual(at(c), home); assert.equal(next.error, null); assert.equal(new Set(next.candidates.map(at)).size, 1);
    // (the nation at both ends of the seven has its second Province there: that one is not far)
    assert.equal(far, ringOf(c.p - near[0].p, c.q - near[0].q) > 7, `${home} is full, then ${at(c)}`);
    alone += far;
    // somebody who lives there already ends it, for the next one of any nation
    const later = rimWorld(g, { villages: { [home]: 11, [at(c)]: 1 } });
    assert.equal(homeFar(later.FS, (await later.plan(f)).candidates[0]), false);
  }
  assert.equal(alone, 30, 'five nations of six, in each of the six orders');
  // elsewhere the question does not arise: before the rim is open, and in a local world
  const w = rimWorld(SEEDS[0]), lone = { p: 0, q: 128, site: 0, faction: 0 };
  assert.equal(homeFar(w.FS, lone), true); assert.equal(homeFar({ ...w.FS, devnetWide: false }, lone), false); assert.equal(homeFar({ ...w.FS, localPlay: { wideLand: {} } }, lone), false); assert.equal(homeFar(w.FS, null), false);
  assert.equal(homeFar({ ...w.FS, overviews: undefined }, lone), false, 'nothing read yet: nothing said');
  const village = d => homeFar({ ...w.FS, overviews: new Map([...w.FS.overviews, ['one more', { ring: 128, provinces: [{ p: -d, q: 128, sites: [1], owners: [3] }] }]]) }, lone);
  assert.deepEqual([village(4), village(5)], [false, true], 'a village four Provinces off, and one five off');
  // (a full Province without a town is in no list any more: the nation's own next place is no neighbour of itself)
  const bare = rimWorld(SEEDS[0], { town: null, villages: { [at((await w.plan(2)).candidates[0])]: 12 } });
  assert.equal(homeFar(bare.FS, (await bare.plan(2)).candidates[0]), true);
  assert.equal(farSaid({ selected: lone, far: true }), true); assert.equal(farSaid({ selected: null, far: true }), false); assert.equal(farSaid({ selected: lone }), false); assert.equal(farSaid(null), false);
});

test('homeFar\'s reach is a march\'s: its steps enter four Provinces at most, so nothing five Provinces off can be reached', () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/home.mjs', import.meta.url), 'utf8');
  assert.equal(Number(/const MARCH_REACH = (\d+);/.exec(src)?.[1]), MAX_PATH_PROVINCES);
  // (and four Provinces off, some place is: the bound is not wider than it has to be)
  let least = Infinity;
  for (const a of TILE_OFFSETS.keys()) for (const b of TILE_OFFSETS.keys()) { const x = tileHex(0, 0, a), y = tileHex(MAX_PATH_PROVINCES, 0, b); least = Math.min(least, hexDistance(x.q, x.r, y.q, y.r)); }
  assert.ok(least <= MAX_PATH_STEPS, `${least} tiles`);
});

test('a village request names the chosen place and two more of its Province, or that one alone', () => {
  const s = (p, q, site) => ({ p, q, site, tile: site, faction: 1, gen: 0 }), a = s(-128, 65, 4), b = s(-128, 65, 9), c = s(-128, 65, 1), other = s(-67, -61, 2);
  assert.deepEqual(requestSites(a, [a, b, c], true), [{ p: -128, q: 65, site: 4 }, { p: -128, q: 65, site: 9 }, { p: -128, q: 65, site: 1 }]);
  assert.deepEqual(requestSites(c, [a, b, c], true).map(x => x.site), [1, 4, 9], 'the chosen one first');
  assert.deepEqual(requestSites(other, [a, b, other], true), [{ p: -67, q: -61, site: 2 }], 'none of another Province');
  assert.deepEqual(requestSites(s(-128, 65, 7), [a, b, c], true).map(x => x.site), [7, 4, 9], 'three at most');
  assert.deepEqual(requestSites(a, [a, b, c], false), [{ p: -128, q: 65, site: 4 }]); assert.deepEqual(requestSites(a, undefined, true), [{ p: -128, q: 65, site: 4 }]);
});

test('no press takes a far place before the card has said so: the first press reads and says it, the second goes on', async () => {
  const g = SEEDS[0], saved = { ...FS }, keep = ACTIONS.join, homeOf = f => rimWorld(g).plan(f).then(r => at(r.candidates[0]));
  const joined = []; ACTIONS.join = async () => { joined.push({ far: FS.homeChoice?.far, at: at(FS.homeChoice.selected) }); return { ok: false }; };
  try {
    for (const [f, far] of [[1, true], [1, false]]) {
      const w = rimWorld(g, far ? { villages: { [await homeOf(f)]: 11 } } : {}); joined.length = 0;
      Object.assign(FS, { ...w.FS, mode: 'play', nowBell: NOW, overviewsBell: undefined, provinces: new Map(), record: null, world: null, citizen: null, resident: null, holdings: [], homeGrant: null, homeChoice: null, homeDropped: null, joinDraft: { faction: f }, wallet: { address: 'somebody' }, land: { stage: 'none' }, meStatus: 'ready', inFlight: 0, notice: null });
      useHerald({ province: async (p, q) => ({ ok: true, province: await w.read(p, q) }), overview: async ring => (w.FS.overviews.has(ring) ? { ok: true, overview: w.FS.overviews.get(ring) } : { ok: false, code: 'NotFound' }), me: async () => ({ ok: false, code: 'Unavailable' }) });
      await confirmHome();
      if (far) {
        assert.deepEqual(joined, [], 'nothing is sent: the place was read for this press');
        assert.equal(farSaid(FS.homeChoice), true); assert.ok(!FS.homeChoice.busy && !FS.homeChoice.error && !FS.homeDropped);
        await confirmHome();
      }
      assert.deepEqual(joined, [{ far, at: at(FS.homeChoice.selected) }], far ? 'the card had said so' : 'a near place: the first press goes on');
      assert.equal(sameHome(FS.homeChoice.selected, FS.homeChoice.candidates[0]), true);
    }
    // before a nation is chosen there are places of three nations on the map: the one that is tapped is measured then
    const w = rimWorld(g, { villages: Object.fromEntries(RIM.filter(x => x.p === -128 && homeNation(x.p, x.q, rimWorld(g).place) < 4).map(x => [at(x), 11])) });
    Object.assign(FS, { ...w.FS, provinces: new Map(), overviewsBell: undefined, homeChoice: null, joinDraft: null, homeFocus: null });
    useHerald({ province: async (p, q) => ({ ok: true, province: await w.read(p, q) }), overview: async ring => (w.FS.overviews.has(ring) ? { ok: true, overview: w.FS.overviews.get(ring) } : { ok: false, code: 'NotFound' }), me: async () => ({ ok: false, code: 'Unavailable' }) });
    await refreshHomes({ force: true });
    assert.equal(FS.homeChoice.selected, null); assert.equal(farSaid(FS.homeChoice), false);
    const said = FS.homeChoice.candidates.map((c, i) => { ACTIONS['home-pick']({ i: String(i) }); assert.equal(sameHome(FS.homeChoice.selected, c), true); return [c.faction, farSaid(FS.homeChoice)]; });
    assert.deepEqual(said, [[4, false], [5, false], [1, true]], 'the near ones of two nations, and what is left of a third');
  } finally { ACTIONS.join = keep; useHerald(null); for (const k of Object.keys(FS)) if (!(k in saved)) delete FS[k]; Object.assign(FS, saved); }
});

/**
 * The rim as the program changes it: a first village is given at once only in a Province where one stands already, with no request of it
 * undecided, on a free place (45 else, before anything is sent); requests are taken side by side, and decided together at the turn's end,
 * one after the other (here in the order they came; the program draws it), each its first place that is still free.
 */
function rimChain(genesis) {
  const villages = {}, requests = [], held = k => villages[k] ??= [];
  const world = () => rimWorld(genesis, { villages, asked: requests.reduce((o, r) => ({ ...o, [r.at]: (o[r.at] ?? 0) + 1 }), {}) });
  return { villages, requests, world,
    place(h) { const v = held(at(h)); assert.ok(v.length, 'no first village at once where none stands'); if (requests.some(r => r.at === at(h)) || v.includes(h.site)) return false; v.push(h.site); return true; },
    file(who, sites) { assert.ok(sites.length >= 1 && sites.length <= 3 && sites.every(s => at(s) === at(sites[0]))); requests.push({ at: at(sites[0]), who, sites }); },
    turnEnds: () => Object.fromEntries(requests.splice(0).map(r => { const v = held(r.at), s = r.sites.find(x => !v.includes(x.site)); if (s) v.push(s.site); return [r.who, s ? `${r.at},${s.site}` : null]; })) };
}
const CONTROLLER = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
/** A piece of the controller's own source, run with stand-ins for what it uses. */
const run = (from, to, before, after, use) => { const a = CONTROLLER.indexOf(from), b = CONTROLLER.indexOf(to, a); assert.ok(a > 0 && b > a, from); return new Function(...Object.keys(use), before + CONTROLLER.slice(a, b + to.length) + after)(...Object.values(use)); };
/** One newcomer's press from the moment the place is chosen (confirmHome's placing step, whole) → what was sent, and what the card says of a failure. `meanwhile`: what somebody else does right before this one's village would be given. */
async function placeFirst(chain, faction, who, { paid = true, meanwhile = null } = {}) {
  const w = chain.world(), choice = await w.plan(faction, who), site = choice.selected = choice.candidates[0], sent = [], said = [], nothing = () => null;
  const FS = { ...w.FS, citizen: { faction }, notice: null, homeGrant: null, homeChoice: choice }, loadEnvelope = async (p, q) => ({ province: await chain.world().read(p, q) });
  const act = async (name, { v, fields }) => {
    if (name === 'FileTicket') { assert.deepEqual(v.sites, fields.sites); chain.file(who, fields.sites); sent.push(`asks for ${fields.sites.map(s => `${at(s)},${s.site}`).join(' or ')}`); return { ok: true, signature: 's' }; }
    assert.equal(name, 'PlaceHome'); assert.deepEqual(fields, { p: v.holding.p, q: v.holding.q, site: v.holding.site });
    meanwhile?.(v.holding); meanwhile = null;
    if (!chain.place(v.holding)) { FS.notice = { ok: false, programCode: 45 }; return undefined; }
    FS.homeGrant = v.holding; sent.push(`is given ${at(v.holding)},${v.holding.site}`); return { ok: true, signature: 's' };
  };
  const page = { FS, homeAsked, homeFar, homePlaceOf, homeRingsOf, planHomes, sameHome, requestSites, ringOf, homeSiteTaken, HOME_SITE_TRIES, loadEnvelope, act, nowBell: () => NOW, L: s => s.join(''), pacingOf: () => ({ firstHomeAtOnce: true }), wideHomes: () => true,
    refreshOverviews: async () => { FS.overviews = chain.world().FS.overviews; }, homeSeed: () => who, homePairRole: nothing, contiguousRings: nothing, worldOf: nothing, firstVillageVia: () => (paid ? { via: 'relay', actor: who, signer: who } : null), PLACE_HOME_BUSY: nothing,
    mine: () => true, pending: nothing, busy: nothing, saveHomePatch: nothing, dropHomeNote: nothing, noteVillageRefusal: nothing, villageRefusal: nothing, onceOnly: nothing, refresh: async () => {}, waitForOwn: async () => true, ticketShown: nothing, notShown: nothing, error: code => { said.push(code); } };
  const nextFreeHome = run('async function nextFreeHome(faction, not) {', '\n}\n', '', 'return nextFreeHome;', page);
  await run('    for (let tries = 1; ; tries++) {\n', '\n    break;\n    }\n', 'return (async () => {', '})();', { ...page, nextFreeHome, site, run: { choice, note: null, sent: new Set() } });
  return { sent, said, wants: choice.candidates.map(c => `${at(c)},${c.site}`) };
}

test('the rim, played: two of one nation in the same turn both get a village in the same Province; the next one gets theirs at once', async () => {
  const chain = rimChain(SEEDS[1]), a = await placeFirst(chain, 1, 'first'), b = await placeFirst(chain, 1, 'second');
  assert.deepEqual([a.sent, b.sent], [[`asks for ${a.wants.join(' or ')}`], [`asks for ${b.wants.join(' or ')}`]]);
  assert.equal(new Set([...a.wants, ...b.wants].map(x => x.split(',').slice(0, 2).join())).size, 1, 'one Province');
  const got = chain.turnEnds(); assert.equal(got.first, a.wants[0]); assert.ok(b.wants.includes(got.second)); assert.notEqual(got.first, got.second);
  const c = await placeFirst(chain, 1, 'third'); assert.deepEqual([c.sent, c.said, chain.requests.length], [[`is given ${c.wants[0]}`], [], 0]);
  // even when all of them want the same place first, the one drawn later has two more in the request
  const same = rimChain(SEEDS[1]); await placeFirst(same, 1, 'x'); await placeFirst(same, 1, 'x'); await placeFirst(same, 1, 'x');
  assert.equal(same.requests.length, 3); same.requests.forEach((r, i) => { r.who = String(i); });
  assert.equal(new Set(Object.values(same.turnEnds())).size, 3); assert.equal(Object.values(same.villages).flat().length, 3);
});

test('the rim, played: a request somebody files in the same seconds turns the village at once into a request there, and a place that is taken into the next one', async () => {
  const start = async () => { const chain = rimChain(SEEDS[3]); await placeFirst(chain, 3, 'founder'); chain.turnEnds(); return chain; };
  let chain = await start(), r = await placeFirst(chain, 3, 'me', { meanwhile: h => chain.file('somebody', [h]) });
  assert.equal(r.sent.length, 1); assert.match(r.sent[0], /^asks for /); assert.deepEqual(r.said, []);
  const got = chain.turnEnds(); assert.ok(got.somebody && got.me && got.me !== got.somebody);
  chain = await start(); r = await placeFirst(chain, 3, 'me', { meanwhile: h => { chain.villages[at(h)].push(h.site); } });
  assert.deepEqual([r.sent, r.said], [[`is given ${r.wants[1]}`], []]);
  // the player's own wallet: a request with one place, as before
  chain = rimChain(SEEDS[3]); r = await placeFirst(chain, 3, 'me', { paid: false }); assert.deepEqual(r.sent, [`asks for ${r.wants[0]}`]);
});

test('the rim, played: the last near place taken in the same seconds is said, and no far one is taken in its stead', async () => {
  const chain = rimChain(SEEDS[0]), home = (await chain.world().plan(2)).candidates[0];
  chain.villages[at(home)] = [...Array(12).keys()].filter(s => s !== TOWN).slice(0, 10);
  const r = await placeFirst(chain, 2, 'me', { meanwhile: h => { chain.villages[at(h)].push(h.site); } });
  assert.deepEqual([r.sent, r.said, r.wants.length], [[], ['SiteUnavailable'], 1]);
  assert.equal(homeFar(chain.world().FS, (await chain.world().plan(2)).candidates[0]), true, 'what is left is far: the card says that before the next press');
});
