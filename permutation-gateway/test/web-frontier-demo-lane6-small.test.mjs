// PRESSES THAT WENT WRONG, AND SENTENCES THAT WERE NOT TRUE (lane 6 of the launch work, 2026-12-28, after the check of 2026-12-27 and
// lane 5's playtest of the same day). One part each:
//   1  a double tap on "Prepare troops in the village" ordered 100 Spearmen: the card that opened stood under the second press;
//   2  the same button pressed again while its card stood open threw away the kind and the number chosen on it;
//   3  the relations card (and the pact card, by the guide's own button) lay over the card a press opened;
//   4  a claim planted on the marker when the war ends before the hold was told to be held for 40 turns, "to win";
//   5  the council's warning named neither the next council nor the place to vote against, nor (verify 2026-12-28) what that vote
//      costs — its button is on the card only while the favour pays for it; the council that completes the streak was told as "chosen
//      once more, it wins";
//   6  a pact offer is gone after three turns, or on turn 60, and the button did not say so; near turn 60 nothing said that every pact ends; the end of
//      an old offer was told beside the pact made since;
//   7  the harvest button showed what the stores count already as "+144";
//   8  where the page sends nothing by itself (devnet), the guide said that it creates a key and sends the request for a village.
// Keyless: stand-in pages, records and the sample world; no browser, no server, nothing signed.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as APP from '../../permutation-server/web/frontier/app.mjs';
import * as hand from '../../permutation-server/web/frontier/hud/hand.mjs';
import * as home from '../../permutation-server/web/frontier/home.mjs';
import { arrivalObjective } from '../../permutation-server/web/frontier/screens/onboarding.mjs';
import { setTurnTerms, setWarLeft } from '../../permutation-server/web/frontier/clock.mjs';
import { setMatch } from '../../permutation-server/web/frontier/matchturn.mjs';
import { lang, setLang } from '../../permutation-server/web/lang.mjs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { warWorldOptions } from '../mcp/headless-match.mjs';
import { PAGE_HOMES } from '../demo/goal-playtest.mjs';
import { outOfReach } from '../screens/demowar.mjs';
import * as PA from '../screens/demopact.mjs';
import { DEMO_DIPLOMACY } from '../screens/demodiplo.mjs';
import * as GOAL from '../demo/src/goalhud.mjs';
import { lateWords } from '../demo/src/goalwords-late.mjs';
import * as NEXT from '../demo/src/nextbtn.mjs';
import * as PACT from '../demo/src/warpact-hud.mjs';
import { drawerOf } from '../../permutation-server/web/frontier/hud/drawer.mjs';
import * as FLASH from '../demo/src/pathexplore.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8'), app = src('../../permutation-server/web/frontier/app.mjs');
const plain = html => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const inLang = (l, f) => { const was = lang(); setLang(l); try { return f(); } finally { setLang(was); } };
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'], JA_NAMES = ['アステル', 'ボレアリス', 'シンダー', 'ダンマール', 'エンバー', 'フィヨルダル'];
// (before the late words are here: what is said only with them waits, and nothing is said in its place)
const waits = ['expPlanted', 'dipRival'].map(kind => GOAL.tellable({ kind, bell: 1 }));
GOAL.takeLateWords(lateWords);
const words = a => GOAL.alertNotice(a).words;
afterEach(() => { setMatch(null); setTurnTerms(false); setWarLeft(null); delete globalThis.__wyllsWarFx; });

// ------------------------------------------------------------------ 1: a double tap
/** A stand-in window with its clock (`at`), its next picture (`draw()`), and presses: `press(t)` → was it heard? */
function pageOf(ms = 450) {
  let t = 0; const on = { pointerdown: [], click: [] }, frames = [];
  const win = { performance: { now: () => t }, requestAnimationFrame: f => frames.push(f), addEventListener: (k, f, first) => { assert.equal(first, true, 'heard before every listener of the page'); on[k].push(f); } };
  const deafen = APP.makeDeafness(win, ms);
  const event = (type, timeStamp, detail, [clientX, clientY, act = null] = []) => { let heard = true; for (const f of on[type]) f({ type, timeStamp, detail, clientX, clientY, target: { closest: s => (act && s.includes(`[data-act="${act}"]`) ? {} : null) }, preventDefault() {}, stopImmediatePropagation() { heard = false; } }); return heard; };
  return { deafen, at: x => { t = x; }, draw: async () => { for (const f of frames.splice(0)) f(); await new Promise(r => setTimeout(r)); },
    press: (from, to = from, seen = to, place) => { t = Math.max(t, seen); const down = event('pointerdown', from, 0, place), click = event('click', to, 1, place); return [down, click]; }, key: () => event('click', t, 0) };
}
const HEARD = [true, true], DEAF = [false, false];

test('from the press that opens the card until 450 ms after its first picture no press is taken, wherever it lands, nor the click it ends in', async () => {
  const p = pageOf();
  assert.deepEqual(p.press(10), HEARD, 'no card has opened: as always');
  p.at(100); p.deafen();
  assert.deepEqual(p.press(180), DEAF, 'a double tap, 80 ms');
  assert.deepEqual(p.press(2_600), DEAF, 'a slow phone has not drawn the card yet: nobody has seen what they press');
  p.at(3_000); await p.draw();
  assert.deepEqual(p.press(3_080), DEAF); assert.deepEqual(p.press(3_449), DEAF);
  assert.deepEqual(p.press(3_440, 3_900), DEAF, 'begun too early, released later: its click neither');
  assert.deepEqual(p.press(3_450), HEARD, 'the card can be read: the next press counts');
  assert.deepEqual(p.press(9_000), HEARD);
});

test('the keys and the page\'s own presses are taken at once; a press is judged by when it was made; a clock read wrongly never leaves the page deaf', async () => {
  const p = pageOf();
  p.at(1_000); p.deafen();
  assert.equal(p.key(), true, 'Enter on a button, and the golden button\'s own click()');
  await p.draw();
  assert.deepEqual(p.press(1_100), DEAF); assert.equal(p.key(), true, '… also right after a press that was not');
  // made at 1,200 while the page was busy, seen at 1,700: the finger did not know the card
  assert.deepEqual(p.press(1_200, 1_210, 1_700), DEAF);
  // an engine that gives no time of its own (0), or another clock's: heard again within a second and a half
  assert.deepEqual(p.press(0, 0, 2_449), DEAF); assert.deepEqual(p.press(0, 0, 2_451), HEARD);
  // … a time still to come (WebKit gives one to a mouse that a program moves): as made now
  p.at(3_000); p.deafen(); await p.draw(); assert.deepEqual(p.press(8e11, 8e11, 3_100), DEAF); assert.deepEqual(p.press(8e11, 8e11, 3_451), HEARD);
  // the next opening starts anew; a page without a frame clock counts from the opening
  p.at(5_000); p.deafen(); await p.draw(); assert.deepEqual(p.press(5_300), DEAF); assert.deepEqual(p.press(5_451), HEARD);
  let now = 0, heard = null; const on = {}, bare = { performance: { now: () => now }, addEventListener: (k, f) => { on[k] = f; } };
  const down = () => { heard = true; on.pointerdown({ type: 'pointerdown', timeStamp: now, preventDefault() {}, stopImmediatePropagation() { heard = false; } }); return heard; };
  APP.makeDeafness(bare, 450)(); assert.equal(down(), false); await new Promise(r => setTimeout(r, 20));
  now = 400; assert.equal(down(), false); now = 451; assert.equal(down(), true, 'never deaf for good');
});

test('a finger that goes on tapping where it opened the card is not heard until it stops: every press refused there starts the 450 ms again; a press on something else is heard after 450 ms as before', async () => {
  const p = pageOf(), tap = (at, place) => p.press(at, at, at, place), GOLD = [300, 700], TRAIN = [195, 760];
  assert.deepEqual(tap(100, GOLD), HEARD); p.deafen(); await p.draw();   // (the first picture, at 100)
  // three, four, five … taps, a third of a second apart: the third one ordered, on a phone, what the card had put under the finger
  for (let t = 400; t <= 3_100; t += 300) assert.deepEqual(tap(t, [GOLD[0] + (t % 40), GOLD[1] - (t % 30)]), DEAF, `the tap at ${t}`);
  assert.deepEqual(tap(3_549, GOLD), DEAF, '449 ms after the last one'); assert.deepEqual(tap(3_999, GOLD), HEARD, '450 ms after it: the finger had stopped');
  // the card known by heart: the button on it pressed too early, and again
  p.at(5_000); assert.deepEqual(tap(5_000, GOLD), HEARD); p.deafen(); await p.draw();
  assert.deepEqual(tap(5_200, TRAIN), DEAF); assert.deepEqual(tap(5_400, TRAIN), DEAF); assert.deepEqual(tap(5_450, TRAIN), HEARD, 'not put off by the presses before it');
  // … a card nobody has seen yet stays closed to every press, and opens 450 ms after its picture
  p.at(7_000); assert.deepEqual(tap(7_000, GOLD), HEARD); p.deafen(); assert.deepEqual(tap(8_000, GOLD), DEAF); assert.deepEqual(tap(9_000, TRAIN), DEAF); await p.draw();
  assert.deepEqual(tap(9_449, TRAIN), DEAF); assert.deepEqual(tap(9_450, TRAIN), HEARD);
});

test('"+", "−" and the kinds of troops order nothing: pressed on beside the button that opened the card, they are heard after 450 ms (on a phone "+" lies 36 to 63 px from it)', async () => {
  for (const act of ['hand-n', 'hand-unit']) {
    const p = pageOf(), tap = (at, place) => p.press(at, at, at, place), GOLD = [300, 700], PLUS = [300, 640, act];
    assert.deepEqual(tap(100, GOLD), HEARD); p.deafen(); await p.draw();
    assert.deepEqual([220, 340, 460, 549].map(t => tap(t, PLUS)), [DEAF, DEAF, DEAF, DEAF]); assert.deepEqual([550, 670, 790].map(t => tap(t, PLUS)), [HEARD, HEARD, HEARD], act);
    // … the button that orders, just as near, is not
    const q = pageOf(), press = (at, place) => q.press(at, at, at, place); press(100, GOLD); q.deafen(); await q.draw(); press(400, [300, 640, 'hand-train']); assert.deepEqual(press(700, [300, 640, 'hand-train']), DEAF);
  }
  const card = src('../../permutation-server/web/frontier/hud/hand.mjs'); assert.match(card, /countRow\('hand-n', /, 'the card\'s own names for them'); assert.match(card, /data-act="hand-unit"/);
});

/** app.mjs `selectVillage`, cut out of the file and run on `FS` with the real bar (hud/subject.mjs) and stand-ins for the rest; `did`: what it called. */
function villages(FS, { proto = false, phone = false, plots = true } = {}) {
  const from = app.indexOf('function selectVillage(i, pop = null) {'), code = app.slice(from, app.indexOf('/** The next (dir +1)', from)), did = [];
  assert.ok(from > 0 && code.length > 800 && code.length < 4_000);
  const say = name => (...a) => { did.push(a.length ? `${name} ${a.filter(x => typeof x === 'string').join()}`.trim() : name); };
  const map = { project: () => ({ x: -9, y: -9 }), size: () => ({ width: 390, height: 844 }), view: { zoom: 1 }, flyTo: say('flyTo') };
  const bar = app.slice(app.indexOf('function handNow() {'), app.indexOf("/** When the selected keep's record", app.indexOf('function handNow() {')));
  const env = { FS: Object.assign(FS, proto ? { proto: {} } : {}), hand: { ...hand, handModel: () => ({ pop: FS.hand?.pop ?? null }) }, phone: () => phone, plotsOn: () => plots, titleUp: () => false, drawerOf, deafen: say('deafen'),
    ackHomeGrant: () => { const h = FS.homeGrant ?? null; if (h) { FS.homeGrant = null; did.push('welcome read'); } return h; }, clearInspection() {}, clearOutbound() {}, endPick: say('endPick'), clearWideSelect() {}, mapRef: map, project: () => ({ x: 0, y: 0 }), tileHex: () => ({ q: 0, r: 0 }),
    hudInsets: () => ({ right: 0, top: 0, bottom: 0 }), camKeep: { touch() {} }, setPop: p => { did.push(`setPop ${p}`); FS.hand = { ...FS.hand, pop: p }; }, invalidate() { did.push('drawn'); } };
  assert.ok(bar.length > 200 && bar.length < 1_000);
  return { did, ...new Function(...Object.keys(env), `${bar}; ${code}; return { select: selectVillage, handNow };`)(...Object.values(env)) };
}
const HOME = { p: 2, q: 0, tile: 30, site: 3, gen: 1 }, FARM = { p: 3, q: 0, tile: 12, site: 1, gen: 1 };
const store = x => ({ mode: 'play', tab: 'map', holdings: [HOME, FARM], provinces: new Map(), activeHolding: 0, view: { lod: 'tile' }, selected: { kind: 'tile', p: 2, q: 0, idx: 30 }, ...x });

test('every way to the troops\' cards goes deaf for the second tap; the building card too, where a press on it orders at once or on a phone; the bar\'s own buttons do not', () => {
  for (const pop of ['train', 'muster', 'promote']) for (const from of [store({ hand: null }), store({ hand: { host: null, pop } })]) assert.equal(villages(from).did.concat(run(from, 0, pop)).filter(x => x === 'deafen').length, 1, pop);
  // (a building pressed on the card starts the choice of its place where the demo has places, and orders nothing: heard at once with a mouse. On a phone the card
  //  comes up under the finger, and in World 4 the press orders)
  for (const [x, deaf] of [[{}, false], [{ phone: true }, true], [{ plots: false }, true], [{ phone: true, plots: false }, true]]) assert.equal(run(store({ hand: null }), 0, 'build', x).includes('deafen'), deaf, JSON.stringify(x));
  for (const x of [{}, { phone: true }, { plots: false }]) assert.ok(!run(store({ hand: null }), 0, null, x).includes('deafen'), 'no card, nothing to press by mistake');
  function run(FS, i, pop, x) { const v = villages(FS, x); v.select(i, pop); return v.did; }
  // the ways: the golden button, the guide's own and World 4's castle card (`next-army`), the guide's step, the to-do list, "Continue: castle"
  const body = (head, end) => app.slice(app.indexOf(head), app.indexOf(end, app.indexOf(head)));
  assert.match(body("  'next-army': d => {", '\n  },'), /selectVillage\(hi, .*'muster' : 'train'\)/);
  assert.match(app, /const deafen = makeDeafness\(_G, GHOST_CLICK_MS\);/); assert.match(app, /const GHOST_CLICK_MS = 450;/);
});

test('a phone\'s first golden button: the first village\'s welcome has the foot of the screen, no card is drawn under it; the card asked for puts it away for good and stands, deaf for the second tap', () => {
  const met = x => store({ hand: null, selected: null, homeGrant: { ...HOME, state: 2 }, ...x });
  for (const pop of ['build', 'train', 'muster']) {
    const FS = met(), v = villages(FS, { phone: true });
    assert.equal(drawerOf(FS).kind, 'home'); assert.equal(v.handNow(), null);
    assert.equal(v.select(0, pop), true);
    assert.deepEqual([FS.homeGrant, drawerOf(FS), v.handNow()], [null, null, { pop }], pop); assert.deepEqual(v.did.slice(0, 2), ['welcome read', 'deafen']); assert.equal(v.did.filter(x => x === 'deafen').length, 1);
    // … asked for again: no welcome is left to put away
    v.did.length = 0; v.select(0, pop); assert.deepEqual(v.did.filter(x => /welcome|deafen/.test(x)), ['deafen']);
  }
  // a wide window has room for both: the welcome stays beside the card; and on a phone it stays when no card is asked for
  for (const [phone, pop] of [[false, 'build'], [false, 'train'], [true, null]]) { const FS = met(), v = villages(FS, { phone }); v.select(0, pop); assert.equal(drawerOf(FS).kind, 'home'); assert.ok(!v.did.includes('welcome read')); if (!phone) assert.deepEqual(v.handNow(), { pop }); }
  // the ways of a phone's golden button, and World 4's
  const body = head => app.slice(app.indexOf(head), app.indexOf('\n  },', app.indexOf(head)));
  assert.match(app, /if \(g\.kind === 'build'\) \{ selectVillage\(hi, 'build'\); return; \}/); assert.match(body("  'village-build': d => {"), /selectVillage\(.*, 'build'\);/); assert.match(body("  'cg-go': d => {"), /selectVillage\(hi, d\.pop\);/);
});

test('the welcome that was put away is noted on this device: neither the next reading of the village nor the next start brings it back; another first village is welcomed', () => {
  const ctl = src('../../permutation-server/web/frontier/controller.mjs'), cut = head => { const at = ctl.indexOf(head); assert.ok(at > 0, head); return ctl.slice(at, ctl.indexOf('\n}\n', at) + 3).replace(/^export /, ''); };
  const kept = new Map(), storage = { get: k => kept.get(k) ?? null, set: (k, v) => { kept.set(k, String(v)); } }, key = home.homeKey({ cluster: 'demo', programId: 'P', seasonId: 7 }, 'A');
  /** The two functions as the page has them, on a page just started with the village `h`. */
  const start = h => { const FS = { season: {}, citizen: { flags: home.HOME_GRANTED }, holdings: [h], homeGrant: null, tab: 'map' };
    const env = { FS, ...home, instantHomeEnabled: () => true, readHome: () => home.loadHome(storage, key), saveHomePatch: x => home.saveHome(storage, key, x), villageInUse: () => false, pacingOf: () => ({ starterHost: 0 }) };
    return { FS, ...new Function(...Object.keys(env), `${cut('function updateHomeGrant() {')}\n${cut('export function ackHomeGrant() {')}\nreturn { read: updateHomeGrant, ack: ackHomeGrant };`)(...Object.values(env)) }; };
  const first = { ...HOME, state: 2 }, page = start(first); page.read(); assert.equal(page.FS.homeGrant, first, 'welcomed'); page.read(); assert.equal(page.FS.homeGrant, first, 'until it is put away');
  assert.equal(page.ack(), first); assert.equal(page.FS.homeGrant, null); page.read(); assert.equal(page.FS.homeGrant, null, 'the next reading');
  const again = start({ ...first }); again.read(); assert.equal(again.FS.homeGrant, null, 'the next start');
  const other = start({ ...first, p: 5, gen: 2 }); other.read(); assert.equal(other.FS.homeGrant?.p, 5, 'another village');
});

// ------------------------------------------------------------------ 2: the choice on the card
test('the same button pressed again: the kind, the number and the place chosen on the card stay; the page over it is still put away', () => {
  for (const pop of ['muster', 'train']) {
    const chosen = { host: null, pop, unit: 3, n: 200, troops: 200, at: { p: 2, q: 0, tile: 14 } }, FS = store({ hand: chosen, tab: 'village', guideOpen: true, report: {}, todoOpen: true });
    const v = villages(FS);
    assert.equal(v.select(0, pop), true);
    assert.equal(FS.hand, chosen, 'the very same card'); assert.deepEqual(FS.hand, { host: null, pop, unit: 3, n: 200, troops: 200, at: { p: 2, q: 0, tile: 14 } });
    assert.deepEqual(v.did, ['deafen', 'drawn'], 'not opened anew, no place let go, the map not moved');
    assert.deepEqual([FS.tab, FS.guideOpen, FS.report, FS.todoOpen], ['map', false, null, false], 'the drawer it was pressed in is closed');
  }
});

test('the guide\'s step pressed while its card stands: the kind and the number chosen on it stay; the card opened by it starts at the guide\'s own', async () => {
  const code = app.match(/^async function guideGo\(\) \{\n[\s\S]*?^\}$/m)[0], own = { muster: 300, train: 200 };
  const go = async (FS, pop, target = {}) => { const v = villages(FS); await new Function('FS', 'guide', 'hand', 'hud', 'selectVillage', 'invalidate', `return ${code.replace(/^async function guideGo/, 'async function')}`)(FS, { guideTarget: () => ({ kind: pop, p: HOME.p, q: HOME.q, tile: HOME.tile, ...target }), guideTroops: () => own[pop] }, hand, { activeHolding: () => FS.holdings[0] }, v.select, () => {})(); return FS.hand; };
  for (const pop of ['muster', 'train']) {
    assert.deepEqual(await go(store({ hand: { host: null, pop, unit: 3, n: 700, troops: 700 } }), pop), { host: null, pop, unit: 3, n: 700, troops: 700 }, `${pop}: 700 archers stay`);
    assert.deepEqual(await go(store({ hand: { host: null, pop, unit: 3, n: 700, troops: 700 } }), pop, { n: 900 }), { host: null, pop, unit: 3, n: 700, troops: 700 }, 'also where the step names its own number');
    // the card opened by the step: the guide's number, as before; so where another card or no card stood
    for (const was of [{ host: null, pop: null }, { host: null, pop: pop === 'train' ? 'muster' : 'train', unit: 3, n: 700, troops: 700 }]) assert.deepEqual(await go(store({ hand: was }), pop), { host: null, pop, unit: 0, n: own[pop], troops: own[pop] }, pop);
    assert.equal((await go(store({ hand: null }), pop, { n: 900 })).n, 900);
  }
});

test('another card, another village, an army in hand, or no card: opened anew, as before', () => {
  const muster = { host: null, pop: 'muster', unit: 3, n: 200 };
  for (const [what, FS, i, pop] of [['the training card', store({ hand: { ...muster } }), 0, 'train'], ['the other village', store({ hand: { ...muster } }), 1, 'muster'], ['no card', store({ hand: { host: null, pop: null } }), 0, 'muster'],
    ['an army in hand', store({ hand: { host: '7', pop: 'march' } }), 0, 'muster'],
    ['put away with the drawer', store({ hand: null }), 0, 'muster'], ['the map elsewhere', store({ hand: { ...muster }, selected: { kind: 'tile', p: 5, q: 5, idx: 3 } }), 0, 'muster'], ['the building card', store({ hand: { host: null, pop: 'build', plot: 4 } }), 0, 'build']]) {
    const v = villages(FS); v.select(i, pop);
    assert.deepEqual(FS.hand, { host: null, pop }, what); assert.ok(v.did.includes(`setPop ${pop}`) && v.did.includes('endPick'), what);
    assert.deepEqual(FS.selected, { kind: 'tile', p: [HOME, FARM][i].p, q: 0, idx: [HOME, FARM][i].tile });
  }
  assert.equal(villages(store({ holdings: [] })).select(0, 'muster'), false, 'no village: nothing');
});

// ------------------------------------------------------------------ 3: what lies over the card
/** startNextButton on a stand-in page: the relations card and the pact card `up`; `press(act)` a person's press on a control with that data-act, `golden()` the button's own. */
async function nextButton(up) {
  const every = globalThis.setInterval, heard = [];
  const make = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, addEventListener() {}, focus() {}, contains: () => false, closest: () => null, querySelector: () => null,
    getClientRects: () => [], getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0 }), appendChild() {}, remove() {}, click() {} });
  const closes = { '#war-pact-card [data-wp="close"]': 'pact', '#demo-rel-panel:not([hidden]) [data-rel-act="close"]': 'relations' };
  const doc = { defaultView: { innerWidth: 390, innerHeight: 844, addEventListener() {} }, head: make(), body: make(), createElement: make, getElementById: () => null, querySelectorAll: () => [],
    querySelector: s => (closes[s] && up.has(closes[s]) ? { click: () => up.delete(closes[s]) } : null), addEventListener: (k, f, first) => { if (k === 'click') { assert.equal(first, true); heard.push(f); } } };
  globalThis.setInterval = () => 0;
  let hooks; try { hooks = NEXT.startNextButton(doc, { lang: () => 'en' }); await new Promise(r => setImmediate(r)); } finally { globalThis.setInterval = every; }
  return { golden: () => hooks.press(0), press: (act, data = {}) => { const b = { dataset: { act, ...data } }, target = { closest: q => (q === '[data-act]' ? b : null) }; for (const f of heard) f({ isTrusted: true, target, preventDefault() {}, stopPropagation() {} }); } };
}

test('the relations card and the pact card are put away before the card they would cover opens: by the golden button and by a press elsewhere', async () => {
  const both = () => new Set(['pact', 'relations']);
  let up = both(); (await nextButton(up)).golden(); assert.deepEqual([...up], [], 'the golden button');
  // the guide's own button, the head of the village's drawer, World 4's castle card; the guide's step; the build card; the bar; the to-do list; a march's card
  for (const act of ['next-army', 'ob-go', 'village-build', 'hand-pop', 'attn-go', 'compose']) { up = both(); (await nextButton(up)).press(act); assert.deepEqual([...up], [], act); }
  for (const act of ['sel-clear', 'tab', 'guide-open', 'train']) { up = both(); (await nextButton(up)).press(act); assert.equal(up.size, 2, `${act}: nothing of the kind opens`); }
  up = both(); const p = await nextButton(up); p.press('hand-pop', { pop: '' }); assert.equal(up.size, 2, 'a card\'s own ×'); p.press('hand-pop', { pop: 'train' }); assert.equal(up.size, 0);
  // only what the page itself has: the two "Close" buttons, and one that is open
  const rel = src('../demo/src/relhud.mjs');
  assert.match(rel, /panel\.id = 'demo-rel-panel'; panel\.hidden = true;/); assert.match(rel, /<button type="button" data-rel-act="close">/);
  assert.ok(NEXT.TOGGLES.includes('#demo-rel-panel:not([hidden]) [data-rel-act="close"]'));
});

// ------------------------------------------------------------------ 4: the player's own claim, too late
/** A record of the War at turn T: the player (0) or rival 3 has just planted on the marker (`holder`), or nobody holds it. */
const claim = (T, holder) => ({ posted: 100, player: 0, turn: 100 + T, need: 3, castles: [], progress: [], war: { left: 75 - T, rules: { matchBells: 75 } },
  exploration: { rules: { holdBells: 40, countFrom: 20 }, start: 100, marker: { p: 1, q: -2, tile: 37 }, holder, held: 0, since: holder === null ? null : 100 + T, reach: null, legs: [], recent: [] } });
const planted = (T, holder) => { setTurnTerms(true); setWarLeft(() => 75 - T); setMatch({ posted: 100, of: 75 }); return GOAL.goalAlerts(claim(T - 1, null), claim(T, holder))[0]; };

test('planted on turn 36 or later: the war ends before the hold — the notice and the flash say so, as a rival\'s claim is told; until turn 35 "hold it"', () => {
  for (let T = 2; T <= 74; T++) {
    const own = planted(T, 0), theirs = planted(T, 3), late = T > 35;
    assert.deepEqual([own.kind, theirs.kind], ['expPlanted', 'expRival']);
    assert.deepEqual([GOAL.lateWin(own), GOAL.lateWin(theirs)], [late, late], `turn ${T}: one rule for both`);
    const said = words(own), rival = words(theirs);
    if (late) {
      assert.match(said.en, /The war ends before 40 turns are up; if nobody wins first, the nation furthest along then wins\.$/); assert.match(said.ja, /40ターン守る前に戦争が終わります。だれも先に勝たなければ、そのときいちばん進んだ国が勝ちます。$/);
      assert.doesNotMatch(said.en + said.ja, /Hold it|守りましょう|勝てません/);
      // (the rival's own sentence, but for who planted it and the push to take it back)
      assert.ok(rival.en.includes(said.en.split('. ').slice(1).join('. '))); assert.ok(rival.ja.includes(said.ja.split('。').slice(1).join('。')));
    } else { assert.match(said.en, /Hold it 40 turns/); assert.match(said.ja, /40ターン守りましょう/); }
    // the flash over the map, by the same record (pathexplore.mjs has its own copy of the rule: the two never part)
    const g = claim(T, 0), from = 100 + 20, ends = FLASH.pastEnd(g, Math.max(from, g.turn) + 40);
    assert.equal(ends, late, `turn ${T}: the flash`);
    for (const l of ['en', 'ja']) {
      const m = { kind: 'planted', nation: 0, own: true, bell: g.turn }, plan = FLASH.momentPlan(m, g.exploration.marker, 40, FLASH.EXPLORE_TEXT[l], null, ends), sub = plan.find(x => x.play === 'banner').args.sub;
      assert.equal(sub, late ? { en: 'The war ends before 40 turns are up', ja: '40ターン守る前に戦争が終わる' }[l] : { en: 'Hold it for 40 turns', ja: '40ターン守り切れば勝利' }[l]);
    }
  }
  assert.equal(FLASH.pastEnd({ turn: 170 }, 999), false, 'no war (the classic demo): never');
  assert.deepEqual(waits, [false, false], 'without the late words both notices wait');
});

test('a claim that cannot be the best at the end either: "you cannot win this way"; it is good news no more, and no push to act follows it', () => {
  globalThis.__wyllsWarFx = { out: () => true };
  const a = planted(60, 0), said = words(a);
  assert.equal(said.en, 'Your host planted your claim on the unexplored marker (turn 60), but you cannot win this way.');
  assert.equal(said.ja, 'あなたの軍勢が未踏の印に旗を立てました（ターン 60）。ただ、この道では勝てません。');
  assert.equal(GOAL.WARNING(a), false);
  const can = { hosts: 2, ready: true, reserve: 0, own: null };
  for (const l of ['en', 'ja']) assert.equal(inLang(l, () => GOAL.alertNotice(a, can).text), said[l]);
  assert.equal(words(planted(20, 0)).en, 'Your host planted your claim on the unexplored marker (turn 20). Hold it 40 turns.', 'in time: as before, whatever the other nations have');
});

/** A war as the page's own, the player on Aster's home. */
async function war(seed = 1) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), ...warWorldOptions({ seed, wall: () => real }), war: true });
  const step = ms => { real += ms; live.clock(); };
  live.seen(); step(4_000); assert.ok(live.testPlay.join(0, PAGE_HOMES[0]).ok); step(6_000);
  setMatch(GOAL.warMatch(live.goal())); setTurnTerms(true); setWarLeft(() => live.goal().war.left); globalThis.__wyllsWarFx = { out: outOfReach };
  return { live, turns: n => { for (let k = 0; k < n; k++) step(12_000); } };
}

test('in a real war: an army of the player\'s reaches the marker on turn 30, and on turn 45: the notice, and the line the page plays over the map', async t => {
  for (const [T, late] of [[30, false], [45, true]]) {
    const w = await war(), shown = [], fx = FLASH.startExploreFx({ fx: { play: (n, a) => { if (n === 'banner') shown.push(a.sub); return [{}]; }, shake: () => true }, on: () => () => {}, world: async () => w.live, every: 1e9, mode: () => 'full' });
    t.after(() => fx.stop());   // (its timer: a red test ends too)
    while (w.live.goal().turn - w.live.goal().posted < T) w.turns(1);
    await fx.poll(true);
    const before = w.live.goal(), n = w.live.explorationLog().length, { p, q, tile } = before.exploration.marker;
    assert.ok(w.live.testPlay.standHost({ faction: 0, unit: 5, troops: 29_000, p, q, tile }).ok); w.turns(2);
    const g = w.live.goal(), a = GOAL.goalAlerts(before, g).find(x => x.kind === 'expPlanted'), m = FLASH.exploreMoments(w.live.explorationLog(), n, 0).find(x => x.kind === 'planted' && x.own);
    assert.ok(a && m && g.exploration.holder === 0, `turn ${T}: planted`);
    assert.equal(/Hold it 40 turns/.test(words(a).en), !late, words(a).en); assert.equal(/The war ends before 40 turns are up|you cannot win this way/.test(words(a).en), late);
    const was = lang(); setLang('en'); try { await fx.poll(true); } finally { setLang(was); }
    assert.deepEqual(shown, [late ? 'The war ends before 40 turns are up' : 'Hold it for 40 turns'], `turn ${T}: over the map`);
  }
});

// ------------------------------------------------------------------ 5: the council
const council = (sessions, T, rules = {}, more = {}) => ({ posted: 100, player: 0, turn: 100 + T, need: 3, castles: [], progress: [], war: { left: 75 - T, rules: { matchBells: 75 } },
  diplomacy: { rules: { ...DEMO_DIPLOMACY, needStreak: 2, needVotes: 3, sessionEvery: 20, firstSession: 25, ...rules }, start: 100, sessions, nextSession: 165, streak: null, favour: [0, 0, 0, 0, 0, 0], ...more } });
const session = (T, chosen, streak) => ({ bell: 100 + T, chosen, streak, total: [0, 0, 0, 0, 0, 0] });

test('a rival chosen by the council: the notice and the banner name the next council\'s turn and where to vote against; the player\'s own names the turn', () => {
  setMatch({ posted: 100, of: 75 });
  const before = council([], 44), g = council([session(45, 4, 1)], 46), [a] = GOAL.goalAlerts(before, g), said = words(a);
  assert.equal(said.en, 'Warning: the world council chose Ember (1/2). Chosen once more at the next council (turn 65), it wins. Win its voters over, or vote against it in the goal card, under Diplomacy (it takes 20 favour).');
  assert.equal(said.ja, '警告：世界会議がエンバーを選びました（1/2）。次の会議（ターン 65）でもう1回選ばれるとエンバーの勝ちです。エンバーに票を入れる国を味方につけるか、目標カードの「外交」で反対票を入れましょう（名声20が要ります）。');
  assert.equal(GOAL.WARNING(a), true);
  const banner = (b, l) => inLang(l, () => plain(GOAL.councilBannerHtml(b, GOAL.TEXT[l]))), [b] = GOAL.councilBanners(before, g);
  assert.match(banner(b, 'en'), /Ember chosen \(1\/2\) Chosen once more at the next council \(turn 65\), Ember wins\. Vote against it in the goal card, under Diplomacy \(20 favour\)\.$/);
  assert.match(banner(b, 'ja'), /（1\/2） ?ターン 65 の会議でもう1回選ばれるとエンバーの勝ち。反対票は目標の「外交」で（名声20）。$/);
  const [mine] = GOAL.councilBanners(before, council([session(45, 0, 1)], 46));
  assert.match(banner(mine, 'en'), /\(1\/2\) Chosen once more at the next council \(turn 65\), you win\.$/); assert.match(banner(mine, 'ja'), /次の会議（ターン 65）でもう1回選ばれると勝ちです。$/);
  // (where a nation must be chosen three times, one more is not enough)
  const three = { needStreak: 3 }, was = council([], 44, three), is = council([session(45, 4, 1)], 46, three);
  assert.match(banner(GOAL.councilBanners(was, is)[0], 'en'), /\(1\/3\) Chosen 2 times more in a row, Ember wins\.$/); assert.equal(words(GOAL.goalAlerts(was, is)[0]).en, 'Warning: the world council chose Ember (1/3). Chosen 2 times more in a row, Ember wins.');
  // where it is: the part of the goal card with the button "1 vote against …"
  for (const [l, head] of [['en', 'Diplomacy'], ['ja', '外交']]) assert.ok(GOAL.TEXT[l].dipTitle.startsWith(head)); assert.match(src('../demo/src/goalhud.mjs'), /data-dg="counter" data-n=/);
});

test('the vote against the chosen nation: its price is said whether the favour pays for it or not — the rule\'s own number, the one on the card\'s button', () => {
  setMatch({ posted: 100, of: 75 });
  for (const [favour, per, pays] of [[0, 20, false], [19, 20, false], [20, 20, true], [47, 20, true], [24, 25, false]]) for (const l of ['en', 'ja']) inLang(l, () => {
    const rules = { favourPerVote: per }, before = council([], 44, rules), g = council([session(45, 4, 1)], 46, rules, { favour: [favour, 0, 0, 0, 0, 0], streak: { nation: 4, count: 1 } });
    const at = `${l}: ${favour} favour, a vote costs ${per}`, [a] = GOAL.goalAlerts(before, g), [b] = GOAL.councilBanners(before, g), card = GOAL.diplomacyRows(GOAL.diplomacyModel(g), GOAL.TEXT[l]);
    assert.ok(words(a)[l].endsWith({ en: `under Diplomacy (it takes ${per} favour).`, ja: `反対票を入れましょう（名声${per}が要ります）。` }[l]), at);
    assert.ok(plain(GOAL.councilBannerHtml(b, GOAL.TEXT[l])).endsWith({ en: `under Diplomacy (${per} favour).`, ja: `反対票は目標の「外交」で（名声${per}）。` }[l]), at);
    // the card itself: the button for that vote only while the favour pays for it, with the same price
    assert.equal(card.includes('data-dg="counter"'), pays, at); assert.equal(plain(card).includes({ en: `1 vote against Ember (${per} favour)`, ja: `エンバーに反対1票（名声${per}）` }[l]), pays, at);
  });
});

test('the council that completes the streak has decided: no "once more", no next council; the war\'s last council as before', () => {
  setMatch({ posted: 100, of: 75 });
  const g = council([session(45, 4, 1), session(65, 4, 2)], 66), [a] = GOAL.goalAlerts(council([session(45, 4, 1)], 64), g), [b] = GOAL.councilBanners(council([session(45, 4, 1)], 64), g);
  assert.equal(words(a).en, "Warning: the world council chose Ember (2/2). Ember's diplomacy win is being confirmed."); assert.equal(words(a).ja, '警告：世界会議がエンバーを選びました（2/2）。エンバーの外交の勝利を確かめています。');
  for (const l of ['en', 'ja']) assert.doesNotMatch(inLang(l, () => plain(GOAL.councilBannerHtml(b, GOAL.TEXT[l]))), /Next council|次の会議|once more|あと/);
  const [z] = GOAL.goalAlerts(council([], 64), council([session(65, 4, 1)], 66));
  assert.equal(words(z).en, 'The last council chose Ember (1/2). No council meets again before the war ends.');
});

// ------------------------------------------------------------------ 6: offers
test('a pact offer says on the button how long it stands, in the two lines a phone has', () => {
  for (const [l, names] of [['en', NAMES], ['ja', JA_NAMES]]) for (const n of names) for (const kind of ['ally', 'truce', 'joint']) for (const k of [1, 2, 3]) {
    const s = NEXT.NEXT_TEXT[l].offer(n, kind, k), [, first, tail] = l === 'ja' ? /^(.+？)(（あと\dターン）)$/.exec(s) : /^(.+\?) (\(\d turns? left\))$/.exec(s);
    assert.ok(tail.includes(String(k)) && (kind === 'joint' ? first === { en: 'Joint attack?', ja: '共同攻撃？' }[l] : first.includes(n)), s);
    // (13 px bold, 133 px a line: ten Japanese letters, or "Truce with Borealis?"; the tail is never broken inside. Measured in the browser)
    assert.ok(first.length <= (l === 'ja' ? 10 : 20), `${first.length}: ${first}`);
  }
  assert.equal(NEXT.NEXT_TEXT.en.offer('Ember', 'truce', 1), 'Truce with Ember? (1 turn left)');
  // … by the pacts' own record, turn by turn; what the player asks of a nation first is worded without a count
  const st = pacts(); assert.equal(PA.offer(st, { from: 4, to: 0, kind: 'ally', bell: 120, share: 35 }).ok, true);
  const said = b => NEXT.nextSteps({ ...PLAY, turn: b, posted: 100, castles: [], pact: PA.pactRecord(st, b, 0) }, { joined: true, holdings: 1, stage: 'final', items: [], name: n => NAMES[n] }).filter(s => s.sub === 'offer').map(s => s.label.en);
  assert.deepEqual([120, 121, 122, 123].map(said), [['Ally with Ember? (3 turns left)'], ['Ally with Ember? (2 turns left)'], ['Ally with Ember? (1 turn left)'], []]);
  assert.equal(NEXT.NEXT_TEXT.en.pact('Ember'), 'Ally with Ember?');
});

test('an offer made shortly before every pact ends: the button counts to the turn the offer is really gone — an alliance, a truce, a joint attack', () => {
  const asks = (st, b) => NEXT.nextSteps({ ...PLAY, turn: b, posted: 100, castles: [], pact: PA.pactRecord(st, b, 0) }, { joined: true, holdings: 1, stage: 'final', items: [], name: n => NAMES[n] }).filter(s => s.sub === 'offer').map(s => s.label);
  for (const kind of ['ally', 'truce', 'joint']) for (let T = 54; T < 60; T++) {
    const st = pacts(), yes = o => { assert.equal(o.ok, true, `${kind} at ${T}: ${o.code}`); return o.offer.id; };
    if (kind === 'joint') { assert.equal(PA.answer(st, { id: yes(PA.offer(st, { from: 2, to: 0, kind: 'ally', bell: 145, share: 35 })), by: 0, yes: true, bell: 145 }).ok, true); for (let b = 146; b <= 100 + T; b++) PA.step(st, b); }
    yes(PA.offer(st, { from: 2, to: 0, kind, bell: 100 + T, share: 35, castle: 4, arrive: 100 + T + 8 }));
    const said = []; let b = 100 + T; for (let l; (l = asks(st, b)).length; PA.step(st, ++b)) said.push(l[0]);
    assert.equal(said.length, Math.min(3, 60 - T), `${kind} at ${T}: the turns it stood`);
    for (const [i, l] of said.entries()) { const k = said.length - i; assert.ok(l.en.endsWith(`? (${k} turn${k === 1 ? '' : 's'} left)`) && l.ja.endsWith(`？（あと${k}ターン）`), `${kind} of turn ${T}, on turn ${T + i}: ${l.en} ${l.ja}`); }
  }
});

const PLAY = { posted: 100, player: 0, result: null };
/** The war strip's lines at turn T of the match, by the real pacts' record. */
const strip = (st, T, l = 'en', player = 0) => plain(PACT.stripRowHtml({ ...PLAY, player, turn: 100 + T, pact: PA.pactRecord(st, 100 + T, player) }, { l, name: n => (l === 'ja' ? JA_NAMES : NAMES)[n] }));
const pacts = () => { const st = PA.createPacts(PA.DEMO_PACT, { allyFrom: 10, lastBell: 60, matchBells: 75 }); st.posted = 100; return st; };

test('an offer that would run half its length or less says that every pact ends on turn 60, and in how many turns', () => {
  const asked = (T, kind) => { const st = pacts(); assert.equal(PA.offer(st, { from: 2, to: 0, kind, bell: 100 + T, share: 35 }).ok, true); return [strip(st, T), strip(st, T, 'ja')]; };
  for (const [T, kind, says] of [[20, 'ally', 0], [49, 'ally', 0], [50, 'ally', 10], [58, 'ally', 2], [45, 'truce', 0], [54, 'truce', 0], [55, 'truce', 5], [59, 'truce', 1]]) {
    const [en, ja] = asked(T, kind);
    assert.match(en, /Accept Decline/);
    if (says) { assert.ok(en.endsWith(`Decline Every pact ends at turn 60 (in ${says} turn${says === 1 ? '' : 's'}).`), en); assert.ok(ja.endsWith(`断る 協定はすべて60ターン目に終わります（あと${says}ターン）。`), ja); } else assert.doesNotMatch(en + ja, /Every pact ends|協定はすべて/, `${kind} at ${T}`);
  }
});

test('the end of an offer is no news beside the pact the two have made since, whoever asked first; alone, and for another nation, it still is', () => {
  const lapsed = (from, to) => { const st = pacts(); assert.equal(PA.offer(st, { from, to, kind: 'ally', bell: 115, share: 35 }).ok, true); for (let b = 116; b <= 118; b++) PA.step(st, b); return st; };
  for (const [from, to, says] of [[2, 0, /The offer from Cinder has run out/], [0, 2, /Cinder did not answer your offer/]]) {
    const st = lapsed(from, to); assert.match(strip(st, 18), says);
    // … then Cinder asks (again), and the player says yes at once
    const o = PA.offer(st, { from: 2, to: 0, kind: 'truce', bell: 118 }); assert.equal(o.ok, true); assert.equal(PA.answer(st, { id: o.offer.id, by: 0, yes: true, bell: 118 }).ok, true);
    const now = strip(st, 18); assert.doesNotMatch(now, says); assert.doesNotMatch(strip(st, 18, 'ja'), /期限が切れました|答えませんでした/);
    const other = lapsed(from, to), p = PA.offer(other, { from: 3, to: 0, kind: 'truce', bell: 118 }); assert.equal(PA.answer(other, { id: p.offer.id, by: 0, yes: true, bell: 118 }).ok, true);
    assert.match(strip(other, 18), says, 'a pact with Dunmar says nothing about Cinder\'s offer');
  }
  // a pact that ran out is news, also when that nation asks for the next one at once (a truce: 10 turns); no longer once the next one is made
  for (const [from, to] of [[2, 0], [0, 2]]) {
    const st = pacts(), first = PA.offer(st, { from, to, kind: 'truce', bell: 115 }); assert.equal(PA.answer(st, { id: first.offer.id, by: to, yes: true, bell: 115 }).ok, true);
    for (let b = 116; b <= 125; b++) PA.step(st, b);
    const next = PA.offer(st, { from, to, kind: 'truce', bell: 125 }), n = NAMES[from]; assert.equal(next.ok, true);
    assert.match(strip(st, 25, 'en', to), new RegExp(`${n} offers a truce[^]*The pact with ${n} ran out`));
    assert.equal(PA.answer(st, { id: next.offer.id, by: to, yes: true, bell: 125 }).ok, true); assert.doesNotMatch(strip(st, 25, 'en', to), /ran out/);
  }
});

// ------------------------------------------------------------------ 7: the harvest button (both pages)
test('the harvest button shows what an hour or a turn brings, not what the stores above count already; the hint still says that', () => {
  const code = src('../../permutation-server/web/frontier/hud/hand.mjs'), line = /figure: (hv\.full\.length \? [^\n]*?), tone: hv\.full/.exec(code)[1];
  const L = (s, ...v) => s.reduce((a, x, i) => a + v[i - 1] + x), figure = (hv, turn) => new Function('hv', 'L', 'fmtNum', 'turnTermsOn', 'rateShown', `return ${line}`)({ full: [], total: 0, perHour: 0, ...hv }, L, String, () => turn, x => x / 5);
  assert.equal(figure({ total: 144, perHour: 60 }, true), '毎ターン +12'); assert.equal(figure({ total: 144, perHour: 60 }, false), '毎時 +60');
  assert.equal(figure({ perHour: 60 }, true), '毎ターン +12', 'as it was with nothing to settle'); assert.equal(figure({ full: [0, 2], total: 9, perHour: 60 }, true), '満杯 2'); assert.equal(figure({}, true), '+0');
  assert.match(code, /前の収穫から .*（上の数字にもう入っています）。押すと蔵の記録に納めます/);
});

// ------------------------------------------------------------------ 8: the guide where the page sends nothing by itself
test('the guide\'s first step: no in-game key is promised, and "sent automatically" only where the page has a key to send with', () => {
  const now = { n: 1, dismissed: false, current: 'join', steps: [{ id: 'join', status: 'now' }] }, FS = x => ({ mode: 'play', land: { stage: 'none' }, holdings: [], ui: {}, ...x }), text = x => arrivalObjective(FS(x), now).text;
  assert.equal(inLang('ja', () => text({})), '六つの国から一つを選んで参加します。選ぶのは国だけです。'); assert.equal(inLang('en', () => text({})), 'Choose one of the six nations to join. The nation is all you choose.');
  const joined = { land: { stage: 'joined' }, citizen: { faction: 0 } };
  for (const key of [{ session: {} }, { resident: {} }]) assert.equal(inLang('en', () => text({ ...joined, ...key })), 'Automatically sending your village request for a free site.');
  for (const none of [{}, { session: null }, { session: {}, sessionProblem: 'expired' }]) assert.equal(inLang('en', () => text({ ...joined, ...none })), 'You have no village yet. "See how it\'s going" shows where things stand and what you can do next.');
  assert.equal(inLang('ja', () => text(joined)), '村はまだありません。「様子を見る」に、いまの様子と、次にできることが出ます。');
  // the rule it follows: controller.mjs sends the request by itself only with a key of its own
  assert.match(src('../../permutation-server/web/frontier/controller.mjs'), /if \(\(!FS\.resident && \(!FS\.session \|\| FS\.sessionProblem\)\) \|\| /);
});
