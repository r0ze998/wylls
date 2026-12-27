import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homeSites, planHomes, homeKey, loadHome, saveHome, homePlaceOf, homeRingsOf, homeAsked, homeAtOnce, homeFar, farSaid, requestSites, sameHome } from '../../permutation-server/web/frontier/home.mjs';
import { ringProvinces, wedgeOf, homeNation, ringOf, tileHex, hexDistance, TILE_OFFSETS } from '../../permutation-server/web/frontier/fgeo.mjs';
import { hash32 } from '../../permutation-server/web/frontier/fjoin.mjs';
import { MAX_PATH_PROVINCES, MAX_PATH_STEPS } from '../../permutation-server/web/frontier/fcaravan.mjs';
import { FS } from '../../permutation-server/web/frontier/fstate.mjs';
import { pacingOf } from '../../permutation-server/web/frontier/fpacing.mjs';
import { useHerald, refresh, refreshHomes, confirmHome, homeSiteTaken, HOME_SITE_TRIES, ACTIONS } from '../../permutation-server/web/frontier/controller.mjs';
import { panelMarkup } from '../../permutation-server/web/frontier/app.mjs';
import { NO_TICKET } from '../../permutation-server/web/frontier/fland.mjs';
import { DEVNET_ACT_INFO_SCHEMA, DEVNET_ACT_NAMES } from '../../permutation-server/web/frontier/flocalplay-act.mjs';
import { createDevnetHomes, beginsAtEdge, WAITS, LOOK_EVERY_MS } from '../../workstreams/13-citizens/resident/devnet/homes.mjs';
import { devnetLimits } from '../../workstreams/13-citizens/resident/devnet/limits.mjs';
import { createObserver } from '../../workstreams/13-citizens/resident/local/observe.mjs';
import { freshState } from '../../workstreams/13-citizens/resident/local/journal.mjs';
import { localCandidates } from '../../workstreams/13-citizens/resident/local/brain.mjs';
import { localStep } from '../../workstreams/13-citizens/resident/local/runner.mjs';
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
  const season = { layoutVersion: 2, programVersion: 4, genesisSeed: genesis, conquestParams: { placement: 2, heartlandMaxRing: 3, rMaxCeiling: 128, pacing: 1 } }, FS = { season, devnetWide: true };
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
      // (the first of the nation's Provinces by P, then Q, and of its places the first in the person's own order; the others in a second one of theirs)
      const home = RIM.filter(x => homeNation(x.p, x.q, w.place) === f).sort((a, b) => a.p - b.p || a.q - b.q)[0], mine = `me ${f}|0`, by = text => (a, b) => hash32(text(a)) - hash32(text(b));
      const [one, ...rest] = [...Array(12).keys()].filter(s => s !== TOWN).sort(by(s => `${mine}|${at(home)},${s}`)), more = rest.sort(by(s => `${s}|${mine}`));
      const got = await w.plan(f, `me ${f}`);
      assert.deepEqual(got.candidates.map(c => [at(c), c.site, c.faction]), [one, ...more.slice(0, 2)].map(s => [at(home), s, f]));
      assert.deepEqual((await w.plan(f, `me ${f}`, { max: 12 })).candidates.map(c => c.site), [one, ...more], 'as many as are asked for, each once');
      assert.equal(got.error, null); assert.equal(got.reads, 1);
      firsts.push(home);
    }
    for (const x of firsts) assert.ok(firsts.every(y => ringOf(x.p - y.p, x.q - y.q) <= 5), 'the six lie side by side');
    // before a nation is chosen: one place in each Province read, as ever
    assert.equal(new Set((await w.plan(null)).candidates.map(at)).size, 3);
  }
});

test('the rim: people who start in the same turn seldom name the same places, for the draw helps nobody whose three are all wanted by others', async () => {
  const w = rimWorld(SEEDS[0]), N = 1500, second = new Map([...Array(12).keys()].filter(s => s !== TOWN).map(s => [s, 0])), orders = new Set();
  for (let i = 0; i < N; i++) {
    const three = (await w.plan(1, createHash('sha256').update(`person ${i}`).digest('hex'))).candidates.map(c => c.site);
    second.set(three[1], second.get(three[1]) + 1); orders.add(three.join());
  }
  // (eleven places: each is the second one for about 136 of 1,500 people. In the order of the first place it was 5 for one and 340 for another, and 69 orders of three came up)
  for (const [s, n] of second) assert.ok(n > 90 && n < 190, `place ${s} is the second one for ${n} of ${N}`);
  assert.ok(orders.size > 500, `${orders.size} orders of three among ${N} people`);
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
  // nor is the edge's own list, while the middle's are there: for no nation, and before one is chosen
  w.FS.overviews.delete(128);
  for (const f of [...NATIONS, null]) { const n = await w.plan(f); assert.deepEqual([n.candidates, n.error, n.reads], [[], 'Unavailable', 0]); }
  // (a local wide world keeps its own way)
  assert.ok((await w.plan(4, 'me', { place: { ...w.place, anyOpen: undefined } })).candidates.length);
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

test('a far place kept from before the page was loaded again: a press waits for the land, the card says it then, and only the next press goes on', async () => {
  const g = SEEDS[0], saved = { ...FS }, keep = ACTIONS.join, joined = []; ACTIONS.join = async () => { joined.push(FS.homeChoice.candidates.length); return { ok: false }; };
  /** The page as it is loaded again (controller refreshHomes: the choice is what the device kept of it), its land read once `go` is called. */
  const load = async opts => {
    const w = rimWorld(g, opts), kept = (await w.plan(1)).candidates[0], o = { go: null, dead: false }, wait = new Promise(r => { o.go = r; }); joined.length = 0;
    Object.assign(FS, { ...w.FS, mode: 'play', nowBell: NOW, overviewsBell: undefined, provinces: new Map(), record: null, world: null, citizen: null, resident: null, holdings: [], homeGrant: null, homeChoice: { candidates: [], selected: kept, rotation: 0 }, homeDropped: null, joinDraft: { faction: 1 }, wallet: { address: 'somebody' }, land: { stage: 'none' }, meStatus: 'ready', inFlight: 0, notice: null });
    useHerald({ province: async (p, q) => { await wait; if (o.dead) throw new Error('no answer'); return { ok: true, province: await w.read(p, q) }; }, overview: async ring => (w.FS.overviews.has(ring) ? { ok: true, overview: w.FS.overviews.get(ring) } : { ok: false, code: 'NotFound' }), me: async () => ({ ok: false, code: 'Unavailable' }) });
    return o;
  };
  try {
    const home = at((await rimWorld(g).plan(1)).candidates[0]);
    for (const far of [true, false]) {
      const page = await load(far ? { villages: { [home]: 11 } } : {}), reading = refreshHomes(), press = confirmHome(); await new Promise(r => setImmediate(r));
      assert.deepEqual([FS.homeChoice.far, FS.homeConfirmWait, joined], [undefined, true, []], 'not known yet: nothing is sent, the button says that it waits');
      page.go(); await Promise.all([reading, press]); assert.equal(farSaid(FS.homeChoice), far);
      if (far) { assert.deepEqual(joined, [], 'it is far: said first'); await confirmHome(); }
      assert.deepEqual(joined, [3], 'the request can name three places');
    }
    // in every other world a kept place is taken as before: the press does not wait for the reading
    const other = await load({}); FS.devnetWide = false; const press = confirmHome(); await new Promise(r => setImmediate(r)); assert.deepEqual([!!FS.homeConfirmWait, FS.homeChoice.busy], [false, true]); other.go(); await press;
    // the land does not answer, or it does and the lists of the map do not: the card says so, and nothing is sent, however often it is pressed
    for (const none of [false, true]) {
      const page = await load({ villages: { [home]: 11 } }); page.dead = !none; page.go(); if (none) FS.overviews = undefined;
      for (let i = 0; i < 2; i++) { await confirmHome(); assert.deepEqual([joined, FS.homeChoice.error?.code, FS.homeConfirmWait, !!FS.homeChoice.selected], [[], 'Unavailable', false, none]); }
    }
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
  const page = { FS, homeAtOnce, homeFar, homePlaceOf, homeRingsOf, planHomes, sameHome, requestSites, ringOf, homeSiteTaken, HOME_SITE_TRIES, loadEnvelope, act, nowBell: () => NOW, L: s => s.join(''), pacingOf, wideHomes: () => true,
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
  // (the next one in the person's order that is still free, in the same Province)
  chain = await start(); r = await placeFirst(chain, 3, 'me', { meanwhile: h => { chain.villages[at(h)].push(h.site); } });
  const where = x => x.replace(/^is given /, '').split(',').slice(0, 2).join(); assert.equal(r.sent.length, 1); assert.match(r.sent[0], /^is given /);
  assert.notEqual(r.sent[0], `is given ${r.wants[0]}`); assert.deepEqual([where(r.sent[0]), r.said], [where(r.wants[0]), []]);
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

// ---------------------------------------------------------------- (launch-lane3, 2026-12-27) the AI residents of that world begin beside its newcomers
// workstreams/13-citizens/resident/devnet/homes.mjs: the page's own planner, once the world's judge has posted its marker. What runs is
// the resident's own observer, rule brain and step over the rim above; its orders change that rim. No key, no network.
const INFO = { schema: DEVNET_ACT_INFO_SCHEMA, cluster: 'devnet', program: 'P', season: 'S', season_id: '4', ruleset_hash: 'ab', commands: [...DEVNET_ACT_NAMES], join: { sponsored: true }, first_village: { sponsored: true } };
const WORLD = { identity: { programId: 'P', seasonAddress: 'S' }, rulesetHash: 'ab', lane: { seasonId: '4' }, info: INFO }, T0 = 1_000_000;
/** What the judge of that world says (its own answers: frontier-ai-march.test.mjs). */
const judged = (marker, more = {}) => ({ ok: true, v: 1, kind: 'world-goals', ruleset: 'wide-flags-v1', effects: { money: 'none', chain: 'none' }, season: { seasonId: '4', programId: 'P' }, bell: NOW, goals: [], wideFlags: { holdBells: 144, flags: [], standings: [] }, achievements: [], world4: { judges: 'world4-judges-v1' }, ...(marker === undefined ? {} : { marker }), ...more });
const POSTED = { posted: { p: -128, q: 60, tile: 30, ring: 128, holdBells: 144, minTroops: 100 } };
const answers = body => async () => new Response(JSON.stringify(body), { status: 200 });
/** One AI resident on `chain`: `turn`, `judge` (the answer to its question, a function) and `over` (parts of the herald) may change; `sent`: its orders, in the words of `placeFirst`. */
function residentOn(chain, nation, who, { judge = answers(judged(POSTED)), record = {}, params = {}, joined = false, over = {}, deps = {}, afterMarker = undefined, meanwhile = null } = {}) {
  const r = { chain, turn: NOW, ms: 0, judge, over, sent: [], log: [], asked: 0, reads: [], joined, village: null, ticket: null, state: freshState({ wallet: who, goal: 'village-first', nation }) }, says = f => (...a) => { r.reads.push(f); return (r.over[f] ?? herald[f])(...a); };
  const season = { ...chain.world().FS.season, seasonId: 4n, genesisTs: BigInt(T0) }; season.conquestParams = { ...season.conquestParams, ...params };
  const herald = {
    season: async () => ({ ok: true, season, record: { rMax: 128, rMaxCeiling: 128, ringsOpened: 129, rings: [0, 1, 2, 3, 4, 5, 128].map(d => ({ d })), ...record } }),
    me: async () => ({ ok: true, record: {}, holdings: r.village ? [r.village] : [], citizen: r.joined ? { faction: nation, flags: 1, ticketEscrow: '0', ticketBell: r.ticket ?? NO_TICKET, ticketNext: 0, ticketSites: [], holding: r.village ? [{ ...r.village, gen: 1 }] : [] } : null }),
    overview2: async ring => ({ ok: true, ...chain.world().FS.overviews.get(ring) }),
    province: async (p, q) => { const province = await chain.world().read(p, q); return province ? { ok: true, province } : { ok: false, code: 'NotFound' }; },
  };
  const h = { season: says('season'), me: says('me'), overview2: says('overview2'), province: says('province') };
  const fetch = async (url, init) => { assert.equal(url, 'https://w4.example/gw/f/goals/state'); assert.equal(init.credentials, 'omit'); r.asked++; return r.judge(); };
  const log = (step, x) => { r.log.push({ step, ...x }); };
  const firstHome = createDevnetHomes({ herald: 'https://w4.example', gateway: 'https://w4.example/gw', world: WORLD, wallet: who, nation, afterMarker, log, now: () => r.ms, fetch, deps: { herald: h } });
  const observe = createObserver({ base: 'https://w4.example', wallet: who, firstHome, deps: { herald: h, getJson: async () => ({ v: 1, live: [9, T0 + 600 * r.turn + 60], finalized: [8, T0] }), publicHomes: async () => { r.reads.push('publicHomes'); return [{ p: 2, q: 1, site: 0 }]; }, ...deps } });
  const send = async (order, { onSigned }) => {
    await onSigned(`s${r.sent.length}`);
    if (order.name === 'Join') { r.joined = true; r.sent.push(`joins ${order.fields.faction}`); }
    else if (order.name === 'FileTicket') { assert.deepEqual(order.v.sites, order.fields.sites); chain.file(who, order.fields.sites); r.ticket = r.turn; r.sent.push(`asks for ${order.fields.sites.map(s => `${at(s)},${s.site}`).join(' or ')}`); }
    else if (order.name === 'PlaceHome') { const x = order.v.holding; assert.deepEqual(order.fields, x); meanwhile?.(x); meanwhile = null; if (!chain.place(x)) { r.sent.push(`is refused ${at(x)},${x.site}`); return { outcome: 'refused', code: 'TicketState', signature: `s${r.sent.length - 1}` }; } r.village = { ...x }; r.sent.push(`is given ${at(x)},${x.site}`); }
    else assert.fail(`nothing but the village is asked for: ${order.name}`);
    return { outcome: 'landed', code: null, signature: `s${r.sent.length - 1}` };
  };
  r.observe = observe; r.firstHome = firstHome; r.season = season;
  r.step = () => localStep({ store: { state: r.state, save() {} }, observe, send, follow: async () => null, bellNow: async () => r.turn, log, limits: devnetLimits(48), nowMs: () => r.ms });
  /** The next turn: `drawn` (chain.turnEnds) decides the requests; then one look a minute, ten times. */
  r.next = async ({ drawn = null } = {}) => { r.turn++; if (drawn) { const got = drawn[who]; r.ticket = null; if (got) { const [p, q, site] = got.split(',').map(Number); r.village = { p, q, site }; } } const did = []; for (let i = 0; i < 10; i++) { r.ms += 60_000; did.push((await r.step()).did); } return did; };
  /** Turns until it has sent `n` orders (one a turn), forty at most. */
  r.until = async n => { for (let i = 0; i < 40 && r.sent.length < n; i++) await r.next(); assert.equal(r.sent.length, n, r.sent.join('; ')); return r.sent; };
  r.waits = () => r.log.filter(l => l.step === 'home').map(l => l.why);
  return r;
}

test('an AI resident begins where the page puts a newcomer with its address: the same place, asked for or at once, in every nation and whatever stands and is asked for there', async () => {
  let atOnce = 0, asked = 0;
  for (const [s, genesis] of SEEDS.entries()) for (const nation of NATIONS) {
    const near = at((await rimWorld(genesis).plan(nation)).candidates[0]), who = `resident ${s}${nation}`;
    for (const [villages, open] of [[[], 0], [[3], 0], [[3], 1], [[], 2], [[0, 1, 2, 3, 4, 5, 7, 8, 9], 0], [[0, 1, 2, 3, 4, 5, 7, 8, 9, 10], 0]]) {
      const start = () => { const c = rimChain(genesis); c.villages[near] = [...villages]; for (let i = 0; i < open; i++) c.requests.push({ at: near, who: `other ${i}`, sites: [{ p: +near.split(',')[0], q: +near.split(',')[1], site: 11 }] }); return c; };
      const page = await placeFirst(start(), nation, who), r = residentOn(start(), nation, who);
      assert.equal((await r.step()).order, 'Join'); r.turn++; r.ms += 60_000; await r.step();
      assert.deepEqual(r.sent, [`joins ${nation}`, ...page.sent], `${near}: ${villages.length} villages, ${open} requests`); assert.deepEqual(r.waits(), []);
      if (page.sent[0].startsWith('is given')) atOnce++; else asked++;
    }
  }
  assert.deepEqual([atOnce, asked], [108, 108]);
});

test('six AI residents, one of each nation, after the first villages of people: six villages in the seven Provinces, no request twice, and nobody waits', async () => {
  for (const genesis of SEEDS) {
    const chain = rimChain(genesis); await placeFirst(chain, 3, 'a person'); chain.turnEnds(); await placeFirst(chain, 3, 'another one');
    const all = NATIONS.map(n => residentOn(chain, n, `resident of ${n}`)); for (const r of all) assert.equal((await r.step()).order, 'Join');
    for (const r of all) await r.next(); const drawn = chain.turnEnds(); for (const r of all) await r.next({ drawn });
    for (const r of all) { assert.ok(r.village, `nation ${r.state.nation}`); assert.ok(r.village.p === -128 && r.village.q >= 62 && r.village.q <= 68, at(r.village)); assert.equal(r.sent.length, 2, r.sent.join('; ')); }
    assert.equal(Object.values(chain.villages).flat().length, 8); assert.equal(new Set(all.map(r => `${at(r.village)},${r.village.site}`)).size, 6);
  }
});

test('until the marker of that world is posted a resident stays outside: nothing is sent and nothing counted, why is said once, and an answer that does not read is no "posted"', async () => {
  const chain = rimChain(SEEDS[0]), r = residentOn(chain, 2, 'early'), status = n => async () => new Response('{}', { status: n });
  const bad = { 'no such route': status(404), 'the gateway is down': status(503), 'no answer at all': async () => { throw new TypeError('fetch failed'); }, 'not written yet': answers({ ok: false, code: 'WorldGoalsNotYet' }), 'a page instead of an answer': async () => new Response('<html>', { status: 200 }),
    'not the judge\'s': answers({ ...judged(POSTED), effects: { money: 'real', chain: 'none' } }), 'another season\'s': answers(judged(POSTED, { season: { seasonId: '3', programId: 'P' } })), 'another program\'s': answers(judged(POSTED, { season: { seasonId: '4', programId: 'Q' } })),
    'no World 4 judge\'s': answers(judged(POSTED, { world4: undefined })), 'nothing of a marker': answers(judged(undefined)), 'a marker that is no place': answers(judged({ posted: { ...POSTED.posted, tile: 61 } })) };
  for (const [what, judge] of Object.entries(bad)) { r.judge = judge; assert.deepEqual([...new Set(await r.next())], ['home-wait'], what); }
  assert.deepEqual(r.waits(), [WAITS.judge]);
  r.judge = answers(judged({ posted: null, why: 'no village yet' })); await r.next(); assert.deepEqual(r.waits(), [WAITS.judge, WAITS.marker]);
  assert.deepEqual([r.sent, r.state.decisions, r.state.nextDecisionBell, chain.requests.length, r.joined], [[], 0, -1, 0, false]);
  // asked once a minute, not at every look; and of the land nothing is read before the marker is there
  assert.equal(r.asked, 120); const n = r.asked; for (let i = 0; i < 5; i++) { r.ms += 1_000; await r.step(); } assert.equal(r.asked, n); assert.deepEqual([...new Set(r.reads)].sort(), ['me', 'season']); assert.equal(r.reads.filter(x => x === 'season').length, 1);
  // posted: at the next look that asks it goes in, then to its place; and a judge that is gone later holds nobody
  r.judge = answers(judged(POSTED)); r.ms += LOOK_EVERY_MS; assert.equal((await r.step()).order, 'Join'); const asked = r.asked; r.judge = status(404); await r.next(); assert.equal(r.sent.length, 2); assert.equal(r.asked, asked);
  assert.deepEqual(r.waits(), [WAITS.judge, WAITS.marker, WAITS.asked]);
  // one that has joined and has no village waits just the same; one with a village asks nobody anything
  const j = residentOn(rimChain(SEEDS[0]), 2, 'joined before', { joined: true, judge: status(404) }); await j.next(); assert.deepEqual([j.sent, j.waits()], [[], [WAITS.judge]]);
  const v = residentOn(rimChain(SEEDS[0]), 2, 'has a village', { joined: true, judge: status(404) }); v.village = { p: 2, q: 0, site: 1 }; await v.next(); assert.deepEqual([v.asked, v.waits(), v.reads.includes('overview2')], [0, [], false]);
  // (an outside AI's bridge: as the page, which waits for no marker)
  const o = residentOn(rimChain(SEEDS[0]), 2, 'somebody else\'s AI', { judge: status(404), afterMarker: false }); await o.step(); assert.deepEqual([o.sent, o.asked], [['joins 2'], 0]);
});

test('the land of its beginning not open, not readable or full: a resident waits, says which, and never takes a far place instead', async () => {
  const genesis = SEEDS[2], near = async n => at((await rimWorld(genesis).plan(n)).candidates[0]), full = [...Array(12).keys()].filter(s => s !== TOWN);
  // the rings of today: the middle is open, the edge is not
  const closed = { ringsOpened: 16, rings: Array.from({ length: 16 }, () => ({})) };
  const c = residentOn(rimChain(genesis), 0, 'c', { record: closed }); await c.next(); assert.deepEqual([c.sent, c.waits(), c.reads.includes('overview2')], [[], [WAITS.closed], false]);
  // (somebody else's player: around the middle as long as that is so, as the page has it for a person; and beside the newcomers from the look on that finds the edge open)
  const a = residentOn(rimChain(genesis), 0, 'a', { record: closed, afterMarker: false }); a.chain.villages['2,1'] = [5]; assert.deepEqual([await a.until(2), a.waits(), a.asked, a.reads.includes('overview2')], [['joins 0', 'is given 2,1,0'], [], 0, false]);
  const record = { ...closed }, b = residentOn(rimChain(genesis), 0, 'b', { record, afterMarker: false }); assert.equal((await b.step()).order, 'Join'); Object.assign(record, { ringsOpened: 129, rings: [0, 1, 2, 3, 4, 5, 128].map(d => ({ d })) });
  assert.deepEqual([(await b.until(2))[1], b.reads.includes('publicHomes')], [(await placeFirst(rimChain(genesis), 0, 'b')).sent[0], false]);
  for (const [what, over] of Object.entries({ season: { season: null }, ring: { overview2: async () => ({ ok: false, code: 'HTTP503' }) }, 'ring, thrown': { overview2: async () => { throw new Error('x'); } }, Province: { province: async () => ({ ok: false, code: 'NotFound' }) } })) {
    const u = residentOn(rimChain(genesis), 0, 'u'); if (over.season === null) { await u.observe(); u.over = { season: async () => ({ ok: false, code: 'network' }) }; u.ms += LOOK_EVERY_MS; } else u.over = over;
    await u.next(); assert.deepEqual([u.sent, u.waits()], [[], [WAITS.unread]], what);
    u.over = {}; await u.next(); assert.equal(u.sent.length, 1, `${what}: read again, and it goes in`); await u.until(2);
  }
  // every place of its nation beside the newcomers is taken: the next one is on another side of the map, and a resident does not go there
  const chain = rimChain(genesis), home = await near(1); chain.villages[home] = [...full]; const f = residentOn(chain, 1, 'f'); await f.next(); assert.deepEqual([f.sent, f.waits(), f.joined], [[], [WAITS.full], false]);
  assert.equal(homeFar(chain.world().FS, (await chain.world().plan(1)).candidates[0]), true);
  chain.villages[home].pop(); assert.deepEqual(await f.until(2), ['joins 1', `is given ${home},11`], 'one is free again');
  const none = rimChain(genesis); for (const k of [...ringProvinces(2), ...ringProvinces(3), ...RIM]) none.villages[at(k)] = [...Array(12).keys()]; const x = residentOn(none, 1, 'x'); await x.next(); assert.deepEqual([x.sent, x.waits(), (await none.world().plan(1)).candidates], [[], [WAITS.full], []], 'nor is there any elsewhere');
  // a request that nobody settles holds the last place for 24 turns, and no longer (nor does it for the program: COHORT_BELLS)
  const old = rimChain(genesis); old.villages[home] = full.slice(0, 10); old.requests.push({ at: home, who: 'somebody', sites: [] }); const o = residentOn(old, 1, 'o'); for (let i = 0; i < 20; i++) await o.next(); assert.deepEqual([o.sent, o.waits()], [[], [WAITS.full]]);
  old.place = h => old.villages[at(h)].push(h.site) > 0; assert.deepEqual(await o.until(2), ['joins 1', `is given ${home},${full[10]}`]); assert.ok(o.turn >= NOW + 24, String(o.turn));
  // the nation with two Provinces there: the second one
  const two = rimChain(genesis), n = NATIONS.find(x => homeNation(-128, 62, rimWorld(genesis).place) === x), first = await near(n); two.villages[first] = [...full]; const t = residentOn(two, n, 't'); await t.until(2);
  const second = t.sent[1].split(' ')[2].split(',').slice(0, 2).join(); assert.notEqual(second, first); assert.ok(['-128,62', '-128,68'].includes(second) && ['-128,62', '-128,68'].includes(first));
});

test('a request that is not decided is waited for and never filed twice; one that was lost, or a place that was taken in the same seconds, is followed by the next', async () => {
  const chain = rimChain(SEEDS[4]), r = residentOn(chain, 5, 'me'); const [, first] = await r.until(2); assert.match(first, /^asks for .+ or .+ or /);
  for (let i = 0; i < 80; i++) await r.next(); assert.equal(r.sent.length, 2, 'eighty turns later: still the one request'); assert.deepEqual(r.waits(), [WAITS.asked]); assert.equal(chain.requests.length, 1);
  // lost at the draw: all three went to others; it asks again, there where the villages stand now
  const places = chain.requests[0].sites, home = at(places[0]); chain.villages[home] = places.map(x => x.site); const drawn = chain.turnEnds(); assert.equal(drawn.me, null); await r.next({ drawn });
  const got = (await r.until(3))[2]; assert.match(got, new RegExp(`^is given ${home},`)); assert.ok(!places.some(x => got.endsWith(`,${x.site}`)));
  // a village at once, and somebody is there first: refused, nothing sent again in that turn, and later another place
  const busy = rimChain(SEEDS[4]); busy.villages[home] = [0]; const b = residentOn(busy, 5, 'b', { meanwhile: x => busy.villages[at(x)].push(x.site) }); await b.until(2); assert.match(b.sent[1], /^is refused /); await b.next(); assert.equal(b.sent.length, 2, 'not in the next turn');
  await b.until(3); assert.match(b.sent[2], /^is given /); assert.notEqual(b.sent[2].split(' ')[2], b.sent[1].split(' ')[2]);
});

test('a place that reads as free and is refused all the same is left for the next one, and three of them for the fourth', async () => {
  const chain = rimChain(SEEDS[4]), home = at((await rimWorld(SEEDS[4]).plan(5)).candidates[0]); chain.villages[home] = [0]; const place = chain.place, refused = [];
  chain.place = h => { if (refused.length < 3) { refused.push(h.site); return false; } return place(h); };
  const r = residentOn(chain, 5, 'r'); await r.until(5); assert.equal(new Set(refused).size, 3); assert.match(r.sent[4], /^is given /); assert.ok(!refused.includes(r.village.site));
});

test('the answer is asked for again when the turn, the nation or the resident\'s own request is another one, and at most once a minute otherwise', async () => {
  const r = residentOn(rimChain(SEEDS[0]), 1, 'r'), ask = x => r.firstHome({ season: r.season, bell: NOW, ...x }), reads = () => r.reads.filter(x => x === 'overview2').length;
  const a = await ask({ faction: 1, landStage: 'joined' }); assert.equal(reads(), 1); r.ms += LOOK_EVERY_MS - 1; assert.equal(await ask({ faction: 1, landStage: 'joined' }), a); assert.equal(reads(), 1);
  const other = await ask({ faction: 2, landStage: 'joined' }); assert.notEqual(at(other.homes[0]), at(a.homes[0])); assert.equal((await ask({ faction: 2, landStage: 'ticket' })).wait, WAITS.asked); assert.equal(reads(), 2);
  assert.equal((await ask({ faction: 2, landStage: 'joined' })).wait, null); assert.equal(reads(), 3); await ask({ faction: 2, landStage: 'joined', bell: NOW + 1 }); assert.equal(reads(), 4);
  r.ms += LOOK_EVERY_MS; await ask({ faction: 2, landStage: 'joined', bell: NOW + 1 }); assert.equal(reads(), 5); assert.equal(r.asked, 1); assert.deepEqual(r.waits(), [WAITS.asked]);
  // (whoever asks the brain alone, as an outside AI's bridge does to show what can be done, hears the reason and is offered nothing)
  const o = { bell: NOW, nowSecs: T0, homeWait: WAITS.full }; for (const obs of [{ ...o, joined: false }, { ...o, joined: true, faction: 1, holding: null, homes: [], landStage: 'joined' }]) assert.deepEqual(localCandidates(obs, freshState({ wallet: 'w', goal: 'village-first', nation: 1 })), { candidates: [], assessment: null, why: [WAITS.full] });
  // the page's own word for "at once", which both use: World 4 only, where a village stands and no request of it is undecided
  const S = pacing => ({ conquestParams: { pacing } }), v = (nSitesUsed, ...ticketCohorts) => ({ nSitesUsed, ticketCohorts });
  assert.deepEqual([[S(1), v(1)], [S(0), v(1)], [S(1), v(0)], [S(1), null], [S(1), v(1, { bell: 9, filed: 2, settled: 1 })], [S(1), v(1, { bell: 9, filed: 2, settled: 2 })], [S(1), v(1, { bell: 0, filed: 1, settled: 0 })]].map(([s, p]) => homeAtOnce(s, p, 30)), [true, false, false, false, false, true, true]);
});

test('every other world: a resident begins where it did before, and nobody is asked for a marker', async () => {
  for (const [what, params, first] of [['no village at once (World 3)', { pacing: 0 }, false], ['a map that never grows to that edge', { rMaxCeiling: 36 }, false], ['no such number at all', { rMaxCeiling: undefined }, false], ['World 4', {}, true]]) {
    const r = residentOn(rimChain(SEEDS[0]), 1, 'r', { params, joined: true, judge: async () => new Response('{}', { status: 404 }) }), obs = await r.observe();
    assert.equal(beginsAtEdge(r.season), first, what); assert.deepEqual([obs.homes, obs.homeWait ?? null, r.reads.includes('publicHomes'), r.asked, r.waits().length], first ? [[], WAITS.judge, false, 1, 1] : [[{ p: 2, q: 1, site: 0 }], null, true, 0, 0], what);
  }
  assert.equal(beginsAtEdge(null), false); assert.equal(new Set(Object.values(WAITS)).size, 6);
  // the observer without that part (a local world's resident): as before
  const r = residentOn(rimChain(SEEDS[0]), 1, 'r', { joined: true, deps: {} }), plain = createObserver({ base: 'https://w4.example', wallet: 'r', deps: { herald: { season: async () => ({ ok: true, season: r.season, record: {} }), me: async () => ({ ok: true, record: {}, holdings: [], citizen: { faction: 1, flags: 1, ticketEscrow: '0', ticketBell: NO_TICKET, ticketNext: 0, ticketSites: [], holding: [] } }) }, getJson: async () => ({ v: 1, live: [9, T0 + 660], finalized: [8, T0] }), publicHomes: async () => [{ p: 1, q: 1, site: 1 }] } });
  const o = await plain(); assert.deepEqual([o.homes, 'homeWait' in o, o.landStage], [[{ p: 1, q: 1, site: 1 }], false, 'joined']);
});
