// vln-followups (owner r0ze 2026-12-16 10:42, inbox 2026-12-16-1042-r0ze-osusume-vom-vln-jl-v768.md; questions
// 2026-12-16-0206-verify-lp1215-nits-questions.md):
//  - Q-VLN-3 (a): while the open order has NO road (the route search answered NO_ROUTE — the march card says "No path there
//    was found" and no arrival, #759), the "While you wait" panel no longer says "Seal and depart this turn and the battle
//    report comes at the earliest in …".
//  - Q-VLN-4 (a) (the next Q-LPT-7 slice; settles Q-LPT-9's shield label): in the War a turn count longer than the turns
//    the war has left is said in words — "Not full this war", "after this war" — and a count that fits inside the war
//    stays a number. (war-shield-label, Q-LPT-9 (a): the shield's words are "Shielded until the war ends", pinned in
//    web-frontier-war-shield-label.test.mjs; this file pins the shield's source lines as they are now.)
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang, L } from '../../permutation-server/web/lang.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { baseProduction } from '../../permutation-server/web/frontier/fland.mjs';
import * as C from '../../permutation-server/web/frontier/clock.mjs';
import { warTurnsLeftOf } from '../../permutation-server/web/frontier/matchturn.mjs';
import * as WP from '../../permutation-server/web/frontier/hud/waitpanel.mjs';
import { took, tookWords, leftWords, whyText } from '../../permutation-server/web/frontier/hud/orderparts.mjs';
import { span, fullWords, emptyWords, resourceTitle } from '../../permutation-server/web/frontier/hud/hud.mjs';
import { waitWords } from '../../permutation-server/web/frontier/screens/march.mjs';
import { dueText, dueHtml } from '../../permutation-server/web/frontier/screens/shell.mjs';

const CJK = /[぀-ヿ㐀-鿿]/;
const WEB = new URL('../../permutation-server/web/frontier/', import.meta.url);
const src = f => readFileSync(new URL(f, WEB), 'utf8');
const plain = m => String(m).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const off = () => { C.setTurnTerms(false); C.setWarLeft(null); setLang('ja'); };
afterEach(off);

// ------------------------------------------------------------------ Q-VLN-3: the wait panel and an order with no road
const GEN = 1_000_000;
const CLOCK = { genesisTs: GEN, drand: { genesis: 0, period: 3 }, margin: 60, window: () => 600 };
const HOME = () => ({ p: 2, q: 0, site: 2, gen: 0, tile: 20, faction: 0, state: 2, order: 1, tier: 0, flags: 0, production: baseProduction(0), upkeep: Array(8).fill(0n), stores: [], reserve: Array(8).fill(0), queue: [],
  transit: [{ state: 0 }], explore: { state: 0 }, lastOwnerAction: 1000n, finalTs: 1n, shieldUntil: 0n });
const HID = hostId({ p: 2, q: 0, site: 2, gen: 0, seq: 1 });
const ENTRY = { id: HID, unit: 0, state: 1, tile: 20, troops: 300000, staminaValue: 120, staminaBell: 10, readyBell: 10, pendOp: 0, fromBell: 10, faction: 0 };
const SEASON = { programVersion: 3, layoutVersion: 2, endBell: 4294967295, bellSecs: 600, minLead: 2, maxLead: 72, conquestParams: { keepBells: 72 } };
const fs = (extra = {}) => ({ mode: 'play', season: SEASON, clock: CLOCK, citizen: { faction: 0, arrivals: 0 }, holdings: [HOME()], nowBell: 10, chain: { now: () => GEN + 10 * 600 + 100 }, land: { stage: 'final' }, inFlight: 0,
  provinces: new Map([['2,0', { province: { p: 2, q: 0, resolvedNext: 10, entries: [ENTRY], ticketCohorts: [], camp: null } }]]),
  conquest: { status: 'ready', keeps: new Map(), events: [] }, marches: [], orders: [], ui: { dismissed: [] }, terrainOf: () => null, ...extra });
const kinds = s => WP.waitModel(s, { offer: { kind: 'practice' } }).timers.map(t => t.kind);

test('Q-VLN-3: an open order with no road — no "seal and depart this turn … at the earliest" line; with a road it is back', () => {
  assert.deepEqual(kinds(fs()), ['nextReport', 'hostReady'], 'no order open: as before');
  for (const routeError of ['NoPath', 'Path', 'PlannerBudget']) {
    const s = fs({ compose: { host: HID, route: null, routeError } });
    assert.equal(WP.noRoadOpen(s), true, routeError);
    assert.deepEqual(kinds(s), ['hostReady'], `${routeError}: the host still "can march now", no report time`);
  }
  // a road found, the search still running, or another refusal (not "no route"): the line stays
  assert.deepEqual(kinds(fs({ compose: { host: HID, route: { secs: 1200 }, routeError: null } })), ['nextReport', 'hostReady']);
  assert.deepEqual(kinds(fs({ compose: { host: HID, route: null, routeError: null } })), ['nextReport', 'hostReady'], 'still searching');
  assert.deepEqual(kinds(fs({ compose: { host: HID, route: null, routeError: 'NotReady' } })), ['nextReport', 'hostReady']);
  assert.deepEqual(kinds(fs({ compose: { host: null, route: null, routeError: 'NoPath' } })), ['nextReport', 'hostReady'], 'no order open');
  // the panel's own markup, JA and EN: the line is gone, the host line stays
  for (const l of ['ja', 'en']) {
    setLang(l);
    const s = fs({ compose: { host: HID, route: null, routeError: 'NoPath' } });
    const lines = WP.waitModel(s, { offer: { kind: 'practice' } }).timers.map(t => plain(WP.timerLine(s, t))).join(' | ');
    assert.doesNotMatch(lines, /封をして出発すると|Seal and depart|at the earliest/i, lines);
    const withRoad = fs({ compose: { host: HID, route: { secs: 1200 }, routeError: null } });
    const shown = WP.waitModel(withRoad, { offer: { kind: 'practice' } }).timers.map(t => plain(WP.timerLine(withRoad, t))).join(' | ');
    assert.match(shown, l === 'ja' ? /このターンに封をして出発すると、戦いの報告は早くて/ : /earliest/i, shown);
  }
});

test('Q-VLN-3: the march card and the panel read the same "no route" list (screens/march.mjs NO_ROUTE)', () => {
  const wp = src('hud/waitpanel.mjs');
  assert.match(wp, /import \{ NO_ROUTE \} from '\.\.\/screens\/march\.mjs';/);
  assert.match(wp, /export const noRoadOpen = FS => !!FS\?\.compose\?\.host && !FS\.compose\.route && NO_ROUTE\.includes\(FS\.compose\.routeError\);/);
  assert.match(wp, /if \(!due && ready && !ended && !noRoadOpen\(FS\)\) \{/);
  assert.match(src('hud/marchcard.mjs'), /const noRoute = !c\.route && NO_ROUTE\.includes\(c\.routeError\);/);
});

// ------------------------------------------------------------------ Q-VLN-4: turn counts longer than the war
test('Q-VLN-4: the turns a war has left — its whole length before the first village, 0 once over, null when unknown', () => {
  assert.equal(warTurnsLeftOf(null, 50), null, 'no match (classic demo, real worlds)');
  assert.equal(warTurnsLeftOf({ known: false, posted: null, of: null }, 50), null, 'record not read yet');
  assert.equal(warTurnsLeftOf({ known: true, posted: null, of: 75 }, 43), 75, 'before the first village');
  assert.equal(warTurnsLeftOf({ known: true, posted: 43, of: 75 }, 43), 75);
  assert.equal(warTurnsLeftOf({ known: true, posted: 43, of: 75 }, 100), 18);
  assert.equal(warTurnsLeftOf({ known: true, posted: 43, of: 75 }, 118), 0);
  assert.equal(warTurnsLeftOf({ known: true, posted: 43, of: 75 }, 130), 0, 'never below 0');
  assert.equal(warTurnsLeftOf({ known: true, posted: 43, of: 75 }, null), null, 'no turn yet');
});

test('Q-VLN-4: pastWar — only with turn terms on and a known war; a count that fits stays a number', () => {
  C.setWarLeft(() => 18);
  assert.equal(C.pastWar(10_000 * 600), false, 'turn terms off: never');
  assert.equal(C.warTurnsLeft(), null);
  C.setTurnTerms(() => true);
  assert.equal(C.warTurnsLeft(), 18);
  assert.equal(C.pastWar(18 * 600), false, '18 turns of 18 left: fits');
  assert.equal(C.pastWar(18 * 600 + 1), true, '19 turns');
  C.setWarLeft(() => null);
  assert.equal(C.pastWar(10_000 * 600), false, 'war length unknown: numbers');
  C.setWarLeft(() => { throw new Error('no page'); });
  assert.equal(C.warTurnsLeft(), null, 'a provider that throws is unknown');
  C.setWarLeft(() => 2.5);
  assert.equal(C.warTurnsLeft(), null, 'not a whole number');
});

test('Q-VLN-4: every turn-count formatter says words past the war, numbers inside it (JA and EN, no CJK in EN)', () => {
  C.setTurnTerms(() => true);
  C.setWarLeft(() => 18);
  const T = n => n * 600;
  const G = 1_000_000, at7 = { chain: { now: () => G + 7 * 600 + 10 }, clock: { genesisTs: G } };
  // inside the war: the #760 numbers
  assert.equal(took(T(3)), '3 ターン');
  assert.equal(tookWords(T(3)), '3 ターン');
  assert.equal(leftWords(T(3)), 'あと 3 ターン');
  assert.equal(fullWords(T(18)), '満杯まで 18 ターン');
  assert.equal(emptyWords(T(2)), '空になるまで 2 ターン');
  assert.equal(dueText(10_000 + T(3), 10_000), '3 ターン後');
  assert.equal(waitWords(at7, T(4) - 10), '4 ターン後');
  // past it: words
  assert.equal(tookWords(T(36)), 'この戦争より長い');
  assert.equal(leftWords(T(19)), 'この戦争では終わりません');
  assert.equal(fullWords(T(273)), 'この戦争では満杯になりません');
  assert.equal(emptyWords(T(40)), 'この戦争では空になりません');
  assert.equal(dueText(10_000 + T(30), 10_000), 'この戦争のあと');
  assert.equal(plain(dueHtml(10_000 + T(30), 10_000)), 'この戦争のあと');
  assert.equal(waitWords(at7, T(25)), 'この戦争のあと');
  assert.equal(waitWords({}, T(19)), 'この戦争のあと', 'without the page clock: its length');
  assert.equal(whyText('QueueFull', { tier: 0, freeIn: T(20) }).endsWith('この戦争のあいだは空きません'), true);
  assert.match(whyText('QueueFull', { tier: 0, freeIn: T(2) }), /あと 2 ターン で空きます$/);
  assert.equal(resourceTitle({ name: '食料', value: 10, cap: 100, perHour: 1, landPerHour: 0, fullIn: T(273), emptyIn: null }).includes('この戦争では満杯になりません'), true);
  // the strip's own span keeps the number: its labels choose the words (fullWords, the countdowns)
  assert.equal(span(T(273)), '273 ターン');
  setLang('en');
  const en = {
    took: tookWords(T(36)), left: leftWords(T(19)), full: fullWords(T(273)), empty: emptyWords(T(40)),
    due: dueText(10_000 + T(30), 10_000), wait: waitWords(at7, T(25)), queue: whyText('QueueFull', { tier: 0, freeIn: T(20) }),
  };
  assert.deepEqual({ ...en, queue: undefined }, { took: 'Longer than this war', left: 'Not done this war', full: 'Not full this war', empty: 'Not empty this war', due: 'after this war', wait: 'after this war', queue: undefined });
  assert.match(en.queue, /No place frees this war$/);
  for (const v of Object.values(en)) assert.doesNotMatch(v, CJK, v);
  assert.equal(fullWords(T(3)), 'Full in 3 turns');
  assert.equal(leftWords(T(1)), 'in 1 turn');
  // the labels the page builds itself (holding.mjs, hand.mjs, hud.mjs, app.mjs): their EN entries, no CJK
  const keys = ['戦争の終わりまで守られています', '戦争の終わりまで', 'この戦争では休眠しません', '建設 この戦争では終わりません', '順番待ち（この戦争では終わりません）',
    '待ち（この戦争では終わりません）', '昇格中 · この戦争では終わりません', '建設の列がいっぱい（この戦争のあいだは空きません）'];
  const out = keys.map(k => L([k]));
  assert.deepEqual(out, ['Shielded until the war ends', 'Until the war ends', 'Not this war', 'Building not done this war', 'Waiting its turn (not done this war)',
    'Waiting (not done this war)', 'Promotion under way · not done this war', 'Queue full (no slot frees this war)']);
  assert.equal(L`残り ${12} ターン`, '12 turns left');
  assert.equal(L`残り ${1} ターン`, '1 turn left');
  // no wallet / sign-up words in any of them
  for (const v of [...out, ...Object.values(en)]) assert.doesNotMatch(v, /wallet|connect|sign[- ]?up|ウォレット|登録/i, v);
});

test('Q-VLN-4: off — the classic demo and every real world keep their clocks, whatever the war says', () => {
  C.setWarLeft(() => 0);
  assert.equal(took(3600), '1時間');
  assert.equal(fullWords(3600 * 50), `満杯まで ${span(3600 * 50)}`);
  assert.equal(leftWords(3600), 'あと 1時間');
  assert.equal(tookWords(3600), '1時間');
});

test('Q-VLN-4: the page wiring and the labels it builds (source)', () => {
  const app = src('app.mjs');
  assert.match(app, /\n  setWarLeft\(\(\) => warTurnsLeftOf\(matchState\(\), FS\.nowBell\)\);\n  setTurnTerms\(\(\) => FS\.sample\?\.demo\?\.war === true\);\n  setTermsPace\(/);
  assert.match(app, /label: `\$\{name\} \$\{pastWar\(doneAt - now\) \? L`この戦争では終わりません` : hud\.span\(doneAt - now\)\}`\.trim\(\)/);
  const h = src('screens/holding.mjs');
  // the shield chip (Q-LPT-9's label) and the village card's shield row
  assert.match(h, /chip\(turnTermsOn\(\) \? \(shieldPastWar\(f\.shieldLeft\) \? L`戦争の終わりまで守られています` : L`保護 あと \$\{fmtNum\(turnsFor\(f\.shieldLeft\)\)\} ターン`\) :/);
  assert.match(h, /row\(L`保護`, shieldPastWar\(f\.shieldLeft\) \? L`戦争の終わりまで` : turnTermsOn\(\) \? L`残り \$\{fmtNum\(turnsFor\(f\.shieldLeft\)\)\} ターン` : L`残り \$\{countdown\(f\.shieldLeft\)\}`\)/);
  assert.match(h, /pastWar\(f\.dormantIn\) \? L`この戦争では休眠しません`/);
  assert.match(h, /<span class="ledger-fullin">\$\{fullWords\(/);
  // (lane6, 2026-12-26: behind the build queue the time is the one until it is done; alone, its own length as before)
  assert.match(h, /\$\{icon\('hourglass'\)\}<span class="nowrap">\$\{doneWords\(c\)\}<\/span>/);
  assert.match(h, /const doneWords = c => \(c\.doneIn > c\.secs \? \(pastWar\(c\.doneIn\) \? L`この戦争のあと` : L`\$\{took\(c\.doneIn\)\}後`\) : tookWords\(c\.secs\)\);/);
  assert.match(h, /pastWar\(queue\.freeIn\) \? L`建設の列がいっぱい（この戦争のあいだは空きません）`/);
  const hand = src('hud/hand.mjs');
  assert.match(hand, /figure: m\.queue\.length \? leftWords\(running\.doneIn\) :/);
  assert.match(hand, /<span class="fan-time">\$\{icon\('hourglass'\)\}\$\{doneWords\(o\)\}<\/span>/);
  assert.match(hand, /const doneSaid = o => \(o\.doneIn > o\.secs \? \(pastWar\(o\.doneIn\) \? L`この戦争のあと` : L`\$\{took\(o\.doneIn\)\}後`\) : tookSaid\(o\.secs\)\);/);
  const hud = src('hud/hud.mjs');
  assert.match(hud, /out\.push\(pastWar\(next\.doneIn\) \? L`建設 この戦争では終わりません` : L`建設 あと \$\{span\(next\.doneIn\)\}`\)/);
  // a warning of something that will not come in this war is not given
  assert.match(hud, /facts\.dormantIn < DORMANT_WARN_SECS && !pastWar\(facts\.dormantIn\)\) out\.push\(\{ kind: 'dormant'/);
  assert.match(hud, /full\.fullIn < 24 \* 3600 && !pastWar\(full\.fullIn\)\) out\.push/);
});
