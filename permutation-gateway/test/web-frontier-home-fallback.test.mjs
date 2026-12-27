// ⑧ doc 31 §1 option A (2026-11-18; page only — no program, ABI or rule change): when the heartland (rings 2 ..
// heartland_max_ring, the only rings PlaceHome places a first village in) has no free site for the viewer's nation, the
// page goes to the program's existing village request (FileTicket, the "札" of doc 31) instead of stopping at
// "no land found yet":
//   - 60 occupied heartland sites (5 provinces × 12) → the planner reads NoFreeHome → `heartlandFull` → the join screen
//     shows the request's wait view with one line of reason (ja / en), the plate's line follows the request, and the
//     request planner picks sites past the heartland;
//   - one open site → the planner, the instant card and the plate are exactly what they were;
//   - a visitor who has not joined is told what beginning with a full nation does, and the one button still begins.
// Pure: decoded records in memory; no network, no key, no chain.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ringProvinces, ringOf, wedgeOf, homeNation } from '../../permutation-server/web/frontier/fgeo.mjs';
import { homeWedge } from '../../permutation-server/web/frontier/fland.mjs';
import { planTicket } from '../../permutation-server/web/frontier/fjoin.mjs';
import { heartlandFull, noFreeHome, homeRingsOpen, planHomes, seasonPlace } from '../../permutation-server/web/frontier/home.mjs';
import { render as join } from '../../permutation-server/web/frontier/screens/join.mjs';
import * as hud from '../../permutation-server/web/frontier/hud/hud.mjs';
import { setLang, L } from '../../permutation-server/web/lang.mjs';
import { againTexts } from '../../permutation-server/web/frontier/fagain.mjs';
import { loadAgainTexts } from '../../permutation-server/web/frontier/fagain-load.mjs';

afterEach(() => setLang('ja'));
const WEB = new URL('../../permutation-server/web/', import.meta.url);
const source = f => readFileSync(new URL(f, WEB), 'utf8');
const seed = n => new Array(32).fill(n);
/** Instant-home Seasons whose heartland is rings 2 .. 3: the wedge rule, and the dispersed rule with its seed. */
const v2 = { layoutVersion: 2, programVersion: 4, conquestParams: { placement: 0, heartlandMaxRing: 3 } };
const v2d = { ...v2, conquestParams: { placement: 1, heartlandMaxRing: 3 }, genesisSeed: Uint8Array.from(seed(1)) };
const m1 = { layoutVersion: 1, programVersion: 1 };
const OPEN = 5;   // rings 0 .. 4 are open: the map has grown one ring past the heartland
const SITES = 12;
const nationOf = (p, q, season) => (seasonPlace(season) ? homeNation(p, q, seasonPlace(season)) : wedgeOf(p, q));

/**
 * A world of rings 2 .. 4 as the herald serves it (ring overviews and decoded Provinces). `held(p, q, site)` says which
 * sites are occupied; an occupied site is held by the province's own nation.
 */
function world(season, held) {
  const provs = [2, 3, 4].flatMap(ring => ringProvinces(ring).map(pr => ({ p: pr.p, q: pr.q, ring })));
  const overviews = new Map([2, 3, 4].map(ring => [ring, { ring, provinces: provs.filter(x => x.ring === ring).map(x => ({ p: x.p, q: x.q,
    sites: Array.from({ length: SITES }, (_, s) => (held(x.p, x.q, s) ? 1 : 0)),
    owners: Array.from({ length: SITES }, (_, s) => (held(x.p, x.q, s) ? nationOf(x.p, x.q, season) ?? 0 : 7)) })) }]));
  const province = (p, q) => ({ p, q, siteCount: SITES, sites: Array.from({ length: SITES }, (_, s) => s * 5),
    siteMirror: Array.from({ length: SITES }, (_, s) => ({ state: held(p, q, s) ? 1 : 0, gen: 0 })), ticketCohorts: [] });
  return { overviews, read: async (p, q) => province(p, q), provs };
}
/** The heartland provinces of nation `f` (rings 2 .. 3 under the season's placement). */
const heartOf = (season, f) => [2, 3].flatMap(ring => ringProvinces(ring)).filter(pr => nationOf(pr.p, pr.q, season) === f);
const inHeart = (season, f) => { const keys = new Set(heartOf(season, f).map(pr => `${pr.p},${pr.q}`)); return (p, q) => keys.has(`${p},${q}`); };
const plan = (season, w, f) => planHomes({ overviews: w.overviews, read: w.read, faction: f, ringsOpen: homeRingsOpen(season, OPEN), seed: 'x', place: seasonPlace(season) });
/** The choice as controller refreshHomes leaves it after a reading (its sentence for NoFreeHome included). */
const choiceOf = (result, f) => ({ ...result, faction: f, selected: result.candidates[0] ?? null, loading: false,
  error: result.error ? { code: result.error, text: L`入植できる土地がまだ見つかりません。候補を更新してください。` } : null });
/** A Citizen of nation `f` that has joined and has no village, on the page in play. */
const joined = (season, f, homeChoice, extra = {}) => ({ mode: 'play', season, meStatus: 'ready', wallet: { address: 'W' }, session: {}, citizen: { faction: f, flags: 1 }, holdings: [],
  provinces: new Map(), nowBell: 10, chain: { now: () => 1000 }, land: { stage: 'joined' }, ui: { dismissed: [] }, homeChoice, ...extra });
const visitor = (season, f, homeChoice, extra = {}) => ({ ...joined(season, f, homeChoice), citizen: null, session: null, land: { stage: 'none' }, joinDraft: { faction: f }, ...extra });
const plain = s => String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const REASON = { ja: /すぐに村を置ける本国の土地は、いま空いていません。代わりに、空いている土地へ村の申し込みを出します。/, en: /The heartland, where a first village is placed at once, has no free site right now\. A village request is sent to open land instead\./ };
const NO_LAND = { ja: /入植できる土地がまだ見つかりません/, en: /No land to settle has been found yet|No free land/ };

test('60 occupied heartland sites: the planner reads NoFreeHome and the page shows the village request, with its reason, in both languages', async () => {
  for (const season of [v2, v2d]) for (const f of [0, 3]) {
    const heart = heartOf(season, f);
    assert.equal(heart.length * SITES, 60, 'the heartland of one nation is 5 provinces of 12 sites');
    const full = inHeart(season, f), w = world(season, (p, q) => full(p, q));
    const result = await plan(season, w, f);
    assert.deepEqual({ n: result.candidates.length, error: result.error }, { n: 0, error: 'NoFreeHome' });
    // (an overview that is behind — it still lists the sites as free — changes nothing: the Provinces themselves are read)
    const stale = { ...w, overviews: world(season, () => false).overviews };
    assert.equal((await plan(season, stale, f)).error, 'NoFreeHome', 'a stale overview: the decoded Provinces decide');

    const FS = joined(season, f, choiceOf(result, f));
    assert.equal(heartlandFull(FS), true);
    for (const lang of ['ja', 'en']) {
      setLang(lang);
      const markup = String(join(FS)), text = plain(markup);
      assert.match(markup, /class="vcard wait-card"/, `${lang}: the request's wait view`);
      assert.match(markup, /data-home-fallback="request"/);
      assert.match(text, REASON[lang], `${lang}: one line of reason`);
      assert.doesNotMatch(markup, /data-act="home-confirm"|data-act="home-reread"/, `${lang}: no button of the planner, which has nowhere to place`);
      assert.doesNotMatch(text, NO_LAND[lang], `${lang}: not the planner's dead end`);
      if (lang === 'en') assert.doesNotMatch(text, /[぀-ヿ一-鿿]/, 'en: no Japanese left in the card');
      // the plate's line follows the request (hud waitingLine), not the planner's sentence
      const line = String(hud.waitingLine(FS));
      assert.doesNotMatch(line, NO_LAND[lang]);
      assert.equal(line, String(hud.waitingLine({ ...FS, season: m1, homeChoice: null })), `${lang}: the same line as a request season's`);
    }
    setLang('ja');
    // a request that was refused or found nothing keeps the reason above its warning
    for (const state of ['failed', 'nofree']) {
      const stuck = String(join({ ...FS, autoTicket: { state, bell: 10, code: 'Unavailable' } }));
      assert.match(stuck, /wait-stuck/); assert.match(stuck, /data-home-fallback="request"/);
      assert.match(stuck, /data-act="auto-ticket"/, 'the one button tries the request again');
    }
  }
});

test('with the heartland full the request planner (unchanged) finds land past it, in the nation\'s own wedge', async () => {
  for (const season of [v2, v2d]) for (const f of [0, 3]) {
    const full = inHeart(season, f), w = world(season, (p, q) => full(p, q));
    const got = await planTicket({ overviews: w.overviews, place: seasonPlace(season), faction: f, ringsOpen: OPEN, seed: 'x', nowBell: 10, read: w.read, homeFull: null });
    assert.equal(got.ok, true); assert.equal(got.source, 'home');
    assert.ok(got.sites.length >= 1 && got.sites.length <= 3);
    for (const s of got.sites) {
      assert.equal(ringOf(s.p, s.q), 4, 'past the heartland: the ring the map grew by');
      assert.equal(wedgeOf(s.p, s.q), homeWedge(f), 'FileTicket\'s wedge rule past the heartland');
      assert.equal(full(s.p, s.q), false);
    }
  }
});

test('one open heartland site: the planner, the instant card and the plate are unchanged', async () => {
  for (const season of [v2, v2d]) for (const f of [0, 3]) {
    const heart = heartOf(season, f), last = heart[heart.length - 1], full = inHeart(season, f);
    // 59 of the 60 are held: site 7 of one province is free
    const w = world(season, (p, q, s) => full(p, q) && !(p === last.p && q === last.q && s === 7));
    const result = await plan(season, w, f);
    assert.equal(result.error, null);
    assert.deepEqual(result.candidates.map(c => [c.p, c.q, c.site]), [[last.p, last.q, 7]], 'the one free site is the candidate');
    const FS = joined(season, f, choiceOf(result, f));
    assert.equal(heartlandFull(FS), false);
    for (const lang of ['ja', 'en']) {
      setLang(lang);
      const markup = String(join(FS));
      assert.match(markup, /data-act="home-confirm"/, `${lang}: the planner's one button`);
      assert.doesNotMatch(markup, /data-home-fallback/);
      assert.equal(markup, String(join({ ...FS, localPlay: { any: 1 } })), 'and the same card as where the fallback is off');
      assert.equal(String(hud.waitingLine(FS)), L`村を築ける土地を探しています…`);
    }
    setLang('ja');
    // a visitor choosing that nation: the nation choice, no fallback line
    const v = String(join(visitor(season, f, choiceOf(result, f))));
    assert.match(v, /data-act="home-confirm"/); assert.doesNotMatch(v, /data-home-fallback/);
  }
});

test('heartlandFull is only a finished "no free home" reading for the Citizen\'s own nation, in an instant-home Season, outside local play', () => {
  const none = { faction: 2, candidates: [], selected: null, error: { code: 'NoFreeHome' } };
  const FS = joined(v2, 2, none);
  assert.equal(heartlandFull(FS), true);
  assert.equal(heartlandFull({ ...FS, homeChoice: { ...none, error: { code: 'Unavailable' } } }), false, 'a reading that failed is not a full heartland');
  assert.equal(heartlandFull({ ...FS, homeChoice: { ...none, error: null, loading: true } }), false, 'a reading under way');
  assert.equal(heartlandFull({ ...FS, homeChoice: { ...none, faction: 3 } }), false, 'another nation\'s reading');
  assert.equal(heartlandFull({ ...FS, homeChoice: null }), false);
  assert.equal(heartlandFull({ ...FS, citizen: null }), false, 'a visitor: the nation choice says it (noFreeHome)');
  assert.equal(heartlandFull({ ...FS, citizen: { flags: 1 }, homeChoice: { candidates: [], error: { code: 'NoFreeHome' } } }), false, 'no nation on either side is not a match');
  assert.equal(heartlandFull({ ...FS, holdings: [{ p: 2, q: 0 }] }), false, 'a village is held');
  assert.equal(heartlandFull({ ...FS, season: m1 }), false, 'a request season has no instant home to fall back from');
  assert.equal(heartlandFull({ ...FS, localPlay: { any: 1 } }), false, 'local play serves no FileTicket: the planner\'s sentence stays');
  // (launch-lane3, 2026-12-27) the page's own request goes out with its own key, or an NFT's resident's: without either, nothing leaves by itself
  assert.equal(heartlandFull({ ...FS, session: null }), false, 'no key in the page'); assert.equal(heartlandFull({ ...FS, session: null, resident: { asset: 'A' } }), true, 'a resident signs with the owner\'s wallet');
  assert.equal(heartlandFull(null), false); assert.equal(heartlandFull({}), false);
  assert.equal(noFreeHome(none, 2), true); assert.equal(noFreeHome(none, 3), false); assert.equal(noFreeHome(none, null), false); assert.equal(noFreeHome(null, 2), false);
  // where the fallback is off, the page is what it was: the planner's card with its sentence and its re-read
  const local = String(join({ ...FS, localPlay: { any: 1 }, homeChoice: { ...none, error: { code: 'NoFreeHome', text: '入植できる土地がまだ見つかりません。候補を更新してください。' } } }));
  assert.match(local, /data-act="home-confirm"/); assert.match(local, /入植できる土地がまだ見つかりません/); assert.doesNotMatch(local, /data-home-fallback/);
});

test('a visitor whose chosen nation is full is told what beginning does, and the one button still begins (ja / en)', async () => {
  const f = 1, full = inHeart(v2d, f), result = await plan(v2d, world(v2d, (p, q) => full(p, q)), f);
  assert.equal(result.error, 'NoFreeHome');
  const WORDS = { ja: /この国は、すぐに村を置ける本国の土地がいま空いていません。.*村の申し込みを出します（村が決まるまで約11〜21分）。本国に空きのある国なら、すぐに村を置けます。/,
    en: /This nation has no free site right now in its heartland.*a village request is sent to open land instead \(about 11 to 21 minutes until the village is decided\)\. A nation with free sites in its heartland places your village at once\./ };
  for (const lang of ['ja', 'en']) {
    setLang(lang);
    const FS = visitor(v2d, f, choiceOf(result, f));
    const markup = String(join(FS)), text = plain(markup);
    assert.match(markup, /data-home-fallback="nation"/); assert.match(text, WORDS[lang], lang);
    assert.match(markup, /data-act="home-confirm" >|data-act="home-confirm">/, `${lang}: the button is not disabled`);
    assert.doesNotMatch(markup, /class="notice error"/, `${lang}: not an error`);
    assert.doesNotMatch(text, NO_LAND[lang]);
    assert.match(markup, /data-act="home-reread"/, 'the candidates can still be read again');
    assert.equal((markup.match(/data-act="pick-faction"/g) ?? []).length, 6, 'another nation can be chosen');
    // another nation looked at, a failed reading, local play: the page's own error line, as before
    for (const other of [visitor(v2d, 2, choiceOf(result, f)), visitor(v2d, f, { ...choiceOf(result, f), error: { code: 'Unavailable', text: 'x' } }), visitor(v2d, f, choiceOf(result, f), { localPlay: { any: 1 } })]) {
      const m = String(join(other));
      assert.doesNotMatch(m, /data-home-fallback/); assert.match(m, /class="notice error"/);
    }
  }
});

test('the controller: a full heartland needs no home choice, the request is filed at once, and a visitor\'s press joins without PlaceHome', () => {
  const ctl = source('frontier/controller.mjs');
  const needs = ctl.slice(ctl.indexOf('function needsHomeChoice()'), ctl.indexOf('function updateHomeGrant()'));
  assert.match(needs, /if \(!FS\.citizen\) return true;[\s\S]*if \(heartlandFull\(FS\)\) return false;[\s\S]*return FS\.land\?\.stage === 'joined'/, 'needsHomeChoice');
  assert.ok(ctl.includes('if (needsHomeChoice()) { await refreshHomes(); if (heartlandFull(FS)) autoTicket().catch('), 'the poll hands a new "full" reading to the request');
  assert.match(ctl, /export async function autoTicket\(\{ force = false \} = \{\}\) \{\n  if \(needsHomeChoice\(\)\) \{ FS\.autoTicket = null; return; \}/, 'autoTicket runs only when no home choice is needed');
  const confirm = ctl.slice(ctl.indexOf('export async function confirmHome()'), ctl.indexOf('// ------------------------------------------------------------------ the first holding, placed automatically'));
  // (launch-lane3, 2026-12-27: and not on devnet, where the page sends no request by itself: web-frontier-home.test.mjs plays that press)
  assert.ok(confirm.includes('const requestInstead = !FS.homeChoice?.selected && !FS.citizen && !FS.resident && !localPlay && !devnetPlay && noFreeHome(FS.homeChoice, faction);'));
  // one flow: the same Join and key steps as a placed village; the request-instead press has no place to check and
  // returns before PlaceHome
  assert.ok(confirm.includes('if (requestInstead) site = { faction };'));
  assert.equal(confirm.split('await ACTIONS.join()').length - 1, 1, 'one Join per confirm, as before');
  const tail = confirm.slice(confirm.indexOf('if (!mine() || !FS.session || FS.sessionProblem) return;'));
  const stop = tail.indexOf('if (requestInstead) {'), place = tail.indexOf("pending('placing');");
  assert.ok(stop > 0 && place > stop, 'the request-instead press ends before the placing step');
  assert.match(tail.slice(stop, place), /if \(heartlandFull\(FS\)\) \{[^\n]*autoTicket\(\)[^\n]*\}\n\s+return;\n\s+\}\n\s*$/, 'it hands over to the request and returns: no PlaceHome');
  assert.ok(confirm.includes('if (reading) run.choice.error = reading;'), 'the reading the press was made on stays');
  // no new order: the request is the program's FileTicket, sent where it always was
  // (wide-local-playable: and the local wide world's one-site rim request, in the confirm, local wide worlds only)
  assert.equal(ctl.split("act('FileTicket'").length - 1, 2);
  // (world4-pacing-impl: the rim request is skipped only in a `pacing` 1 world whose rim province is settled — atOnce)
  // (launch-lane3, 2026-12-27: and a player with the rent of an earlier request in their record asks everywhere, while the operator pays: web-frontier-home.test.mjs plays it)
  assert.equal(ctl.split("if (!atOnce && wideHomes() && ringOf(site.p, site.q) > Number(FS.season?.conquestParams?.heartlandMaxRing ?? 3) || (FS.land?.escrow && firstVillageVia())) {").length - 1, 1);
  // both languages have the two sentences
  const en = source('lang/en-frontier-play.mjs');
  assert.ok(en.includes('"すぐに村を置ける本国の土地は、いま空いていません。代わりに、空いている土地へ村の申し込みを出します。":'));
  assert.ok(en.includes('"この国は、すぐに村を置ける本国の土地がいま空いていません。この国で始めると、代わりに空いている土地へ村の申し込みを出します（村が決まるまで約11〜21分）。本国に空きのある国なら、すぐに村を置けます。":'));
});

// (launch-lane3, 2026-12-27) A first village that would stand far from everybody (home.mjs homeFar; what counts as far: web-frontier-home.test.mjs).
test('a first place far from everybody is said on both cards before the press, in both languages; a near one is not', async () => {
  const f = 1, home = { p: -67, q: -61, site: 2, tile: 10, faction: f, gen: 0 }, other = { ...home, site: 9 };
  const choice = (selected, far = true) => ({ faction: f, candidates: [home, { ...home, site: 4 }], selected, far, loading: false, error: null });
  const line = m => plain(/<p class="[^"]*" role="status" data-home-far="1">([^]*?)<\/p>/.exec(String(m))?.[1] ?? '').trim();
  // the sentences come after the page's first load: until then the line stands all the same, and says that a part of the page is missing
  assert.equal(againTexts.farHome, undefined);
  assert.equal(line(join(visitor(v2d, f, choice(home)))), 'ページの一部を読み込めませんでした。電波のよいところで読み込み直してから、もう一度押してください。');
  await loadAgainTexts();
  const WORDS = {
    ja: { none: 'この国には、ほかの村に近い土地がいまは空いていません。', far: '最初の村は、ほかの村から遠く離れた土地に建ちます。1回の進軍では、どの村にも届きません。', nation: '近くで始めたい時は、ほかの国も見てください。', gap: '' },
    en: { none: 'This nation has no free land near other villages right now.', far: 'Your first village will stand far from every other village: a single march reaches none of them.', nation: 'To start near others, look at the other nations too.', gap: ' ' } };
  for (const lang of ['ja', 'en']) {
    setLang(lang);
    const w = WORDS[lang], both = FS => String(join(FS));
    // before joining: another nation is still open to the visitor
    const v = both(visitor(v2d, f, choice(home)));
    assert.equal(line(v), [w.none, w.far, w.nation].join(w.gap)); assert.match(v, /class="nc-early" role="status" data-home-far/);
    assert.match(v, /data-act="home-confirm" >|data-act="home-confirm">/, `${lang}: the start stays open`);
    // joined, no village yet: the nation stands
    const j = both(joined(v2d, f, choice(home)));
    assert.equal(line(j), [w.none, w.far].join(w.gap)); assert.match(j, /data-act="home-confirm"/);
    // a place the person tapped on the map: nothing is said of the nation's other land
    for (const FS of [visitor(v2d, f, choice(other)), joined(v2d, f, choice(other))]) assert.equal(line(both(FS)), w.far);
    // (once, right above the start, so that whoever can press the one has the other in sight; how much is in sight: join-readable.screen.mjs)
    const guest = from => ({ ...visitor(v2d, f, choice(home)), wallet: null, walletList: [], devnetPlay: { sponsoredVillage: true }, sponsor: { open: true }, arrival: from });
    for (const [FS, start] of [[visitor(v2d, f, choice(home)), 'home-confirm'], [joined(v2d, f, choice(home)), 'home-confirm'], [guest(null), 'guest-join'], [guest({ from: 'demo', nation: f }), 'guest-join']]) {
      const m = both(FS); assert.equal(m.split('data-home-far').length, 2);
      assert.match(m, new RegExp(`data-home-far="1">[^<]*</p>\\s*(<div class="(nc-go|actions)">\\s*)?<button type="button" class="btn primary[^"]*"[^>]*data-act="${start}"`));
    }
    // (no key chosen yet: before the keys)
    const none = both({ ...visitor(v2d, f, choice(home)), wallet: null, walletList: [{ name: 'A', why: null }] }); assert.ok(none.indexOf('data-home-far') > 0 && none.indexOf('data-home-far') < none.indexOf('class="nc-wallet"'));
    // near, none chosen yet, another nation being read: no such line
    for (const c of [choice(home, false), { ...choice(home), far: undefined }, choice(null), { ...choice(null), loading: true }, null]) for (const FS of [visitor(v2d, f, c), joined(v2d, f, c)]) assert.equal(/data-home-far/.test(both(FS)), false);
  }
});

// (launch-lane3, 2026-12-27) World 4: the page has no key of its own, so it sends no request by itself (controller.mjs autoTicket). Somebody whose nation had no
// free place read "a request is being sent" on a card without a button, and the land was never read again.
test('devnet: who has joined a full nation gets a card that says so, with the button that looks again and asks; a visitor is told to choose another; nobody reads that a request leaves by itself', async t => {
  const f = 1, full = inHeart(v2d, f), result = await plan(v2d, world(v2d, (p, q) => full(p, q)), f); assert.equal(result.error, 'NoFreeHome');
  await loadAgainTexts(); const { pays } = againTexts; t.after(() => { againTexts.pays = pays; setLang('ja'); }); againTexts.pays = () => ({ via: 'relay' });
  const said = FS => ({ ...FS, homeChoice: { ...choiceOf(result, f), error: { code: 'NoFreeHome', text: againTexts.noPlace(FS) } } }), lane = { session: null, devnetPlay: { relay: 'x', sponsoredVillage: true }, guest: true };
  const none = { p: 0, q: 0, site: 0 }, asked = { faction: f, flags: 1, ticketSites: [{ p: -128, q: 64, site: 3 }, none, none] };
  const W = {
    ja: { me: 'あなたの国では、いま村を置ける土地が見つかりません。このページは、ターンごとに探し直します。', look: '下のボタンでも、すぐに探し直せます。見つかれば、村を申し込めます。', name: '村を置ける土地が空くのを待っています', lost: '今回は村をもらえませんでした', go: '村を築いて始める', plain: '最初の村を置いています', used: '無料で申し込める3回を使い切りました。', practice: '練習で戦う', other: 'この国では、いま村を置ける土地が見つかりません。ほかの国を選ぶか、少したってから下のボタンを押してください。' },
    en: { me: 'No free land for a village was found in your nation right now. This page looks again every turn.', look: 'The button below looks again at once. If it finds a place, you can ask for a village.', name: 'Waiting for free land for your village', lost: 'No village this time', go: 'Found a village and begin', plain: 'Placing your first village', used: 'You have used all 3 of your free village requests.', practice: 'Fight a practice clash', other: 'No free land for a village was found in this nation right now. Choose another nation, or press the button below later.' } };
  for (const lang of ['ja', 'en']) {
    setLang(lang); const w = W[lang], itself = /自動で|automatically/;
    for (const more of [lane, { ...lane, guest: false }, { ...lane, guest: false, citizen: asked }]) {
      const me = said(joined(v2d, f, null, more)), markup = String(join(me)), text = plain(markup).trim(), name = more.citizen ? w.lost : w.name;
      assert.equal(heartlandFull(me), false);
      assert.ok(text.includes(` ${name} `), text); assert.ok(text.includes(` ${w.me} `)); assert.ok(text.endsWith(` ${w.look} ${w.go}`), text); assert.doesNotMatch(text, itself); assert.doesNotMatch(markup, /data-home-fallback|data-act="auto-ticket"/);
      assert.match(markup, /<div class="actions"><button type="button" class="btn primary" data-act="home-confirm"><svg [^>]*><use href="[^"]*home"/, 'the button is there to press'); assert.doesNotMatch(markup, /data-act="home-reread"/, 'one button: it reads the land again and asks');
      assert.equal(String(hud.waitingLine(me)), w.me, 'and the plate beside the map says the same');
      // a press reads the land again: the button waits, and nothing is promised meanwhile; a place has come: the card with its button, as ever
      assert.doesNotMatch(plain(join({ ...me, homeConfirmWait: true })), itself); assert.match(String(join({ ...me, homeConfirmWait: true })), /aria-busy="true"/);
      const open = plain(join({ ...me, homeChoice: { ...me.homeChoice, error: null } })); assert.ok(open.includes(more.citizen ? w.lost : w.plain) && !open.includes(w.me));
    }
    // a player without a wallet whom nobody pays for (asked once, at a gateway that pays for one request; or it pays for none now): no word that a press would bring a village
    for (const [who, by] of [[{ ...lane, citizen: asked }, againTexts.pays], [lane, () => null]]) {
      const now = againTexts.pays; againTexts.pays = by; const over = plain(join(said(joined(v2d, f, null, who)))); againTexts.pays = now;
      assert.ok(over.includes(w.me) && over.includes(w.plain)); assert.ok(!over.includes(w.look) && !over.includes(w.name)); assert.doesNotMatch(over, itself);
    }
    // whose free requests are used up, without a wallet: a place that is found would not help them, so nothing speaks of looking for one (`over`: the gateway's own word, heard by goOn)
    const over = { ...lane, citizen: asked, wallet: { address: `over ${lang}` }, devnetPlay: { ...lane.devnetPlay, villageTries: 3 } }, no = { code: 'SponsorVillageUsed', guest: true, tries: 3 };
    assert.ok(plain(join(said(joined(v2d, f, null, over)))).includes(w.me), 'before that word'); await againTexts.goOn({ ...no }, { ...joined(v2d, f, null, over), notice: { ok: false, ...no } }, {}, () => true, () => {}, () => {});
    const done = said(joined(v2d, f, null, over)), card = plain(join(done)).trim(); assert.ok(card.endsWith(` ${w.used} ${w.practice}`), card); assert.ok(card.includes(` ${w.lost} `)); assert.ok(!card.includes(w.me) && !card.includes(w.look)); assert.equal(card.split(w.used).length, 2, 'said once'); assert.equal(String(hud.waitingLine(done)), w.used);
    // before joining: the nation can still be another one, so nothing says that beginning with this one sends a request
    for (const more of [lane, { ...lane, wallet: null, walletList: [], sponsor: { open: true } }]) {
      const v = String(join(said(visitor(v2d, f, null, more)))); assert.ok(plain(v).includes(` ${w.other} `), plain(v)); assert.doesNotMatch(v, /data-home-fallback/); assert.match(v, /data-act="home-reread"/); assert.equal((v.match(/data-act="pick-faction"/g) ?? []).length, 6);
      // (said once, right above the start: a phone shows nothing of what stands below it. Another failure stands where it stood)
      assert.equal(v.split(w.other).length, 2); assert.match(v, new RegExp(`class="nc-early" role="status" data-home-far="none">${w.other.replaceAll('.', '\\.')}</p>\\s*(<div class="nc-go">\\s*)?<button type="button" class="btn primary[^"]*"[^>]*data-act="${more.sponsor ? 'guest-join' : 'home-confirm'}"`));
      const down = String(join({ ...visitor(v2d, f, { ...choiceOf(result, f), error: { code: 'Unavailable', text: 'X1' } }, more) })); assert.doesNotMatch(down, /data-home-far/); assert.match(down, /<p class="notice error" role="alert">X1</); assert.ok(down.indexOf('X1') > down.indexOf('data-stable="join-go"'));
    }
    // (nor while the gateway has not said yet what it carries)
    assert.doesNotMatch(String(join({ ...visitor(v2d, f, choiceOf(result, f)), devnetPlayPending: true })), /data-home-fallback/);
    // whose village is gone, in the moment before the page has asked: announced by one that asks by itself, and by no other
    const gone = more => plain(join({ ...joined(v2d, f, null, more), land: { stage: 'refugee', ticket: null } })); assert.match(gone({}), lang === 'ja' ? /まもなく村の申し込みを自動で出します。/ : /Your village request will be sent automatically in a moment\./); assert.doesNotMatch(gone(lane), itself);
    // everywhere else: the words the page had
    for (const FS of [joined(v2d, f, null), visitor(v2d, f, null), joined(v2d, f, null, { session: null, localPlay: { any: 1 } }), joined(v2d, f, null, { ...lane, resident: { asset: 'A' } })]) assert.equal(againTexts.noPlace(FS), null);
  }
});
