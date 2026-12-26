// The Frontier HUD models (web/frontier/hud/hud.mjs): the next-bell pill's
// bar and urgency, the resource strip's time to full, the attention items
// and the active holding.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as hud from '../../permutation-server/web/frontier/hud/hud.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const clock = { genesisTs: 1000, endBell: 10_000 };
const store = (value, perHour, cap) => ({ value: value * 1000, frac: 0, rate: perHour * 1000, cap: cap * 1000, t0: 0 });
const holding = (p = 2, q = 0, stores = [store(100, 60, 200), store(0, 0, 100), store(50, 0, 50)]) => ({ p, q, site: 3, tier: 1, stores });

test('bell pill: bar fraction and urgency across the ten minutes', () => {
  const at = s => hud.bellModel(clock, 1000 + s);
  assert.equal(at(0).frac, 0);
  assert.equal(at(0).urgency, 'calm');
  assert.equal(at(300).frac, 0.5);
  assert.equal(at(600 - 121).urgency, 'calm');
  assert.equal(at(600 - 120).urgency, 'warn');
  assert.equal(at(600 - 30).urgency, 'crit');
  assert.equal(hud.bellModel(clock, 500).urgency, 'calm', 'before genesis: no urgency');
  assert.equal(hud.bellModel(null, null).frac, 0);
});

test('resource strip: only produced or held stores, time to full, full and near-full', () => {
  const r = hud.resourceModel(holding(), 0);
  assert.deepEqual(r.map(x => x.resource), ['Food', 'Stone'], 'an empty store with no production is left out');
  assert.equal(r[0].fullIn, 6000, '100 more at 60 an hour: 100 minutes');
  assert.equal(r[0].state, 'ok');
  assert.equal(r[1].state, 'full');
  assert.equal(r[1].fullIn, 0);
  assert.equal(hud.resourceModel(holding(), 3000)[0].state, 'near', 'within an hour of the cap');
  assert.deepEqual(hud.resourceModel(null, 0), []);
});

test('span: minutes, hours, days', () => {
  setLang('ja');
  assert.equal(hud.span(90), '1:30');
  assert.equal(hud.span(3 * 3600 + 20 * 60), '3時間20分');
  assert.equal(hud.span(5 * 86_400 + 5), '5日');
  setLang('en');
  assert.equal(hud.span(86_400), '1 day');
  assert.equal(hud.span(2 * 86_400), '2 days');
  setLang('ja');
});

test('attention: incoming first, then settlements, the unsent draft, full stores; the pill counts them', () => {
  const FS = {
    holdings: [holding()], chain: { now: () => 0 },
    incoming: [{ bell: 44, holding: { p: 2, q: 0 }, hosts: 2, troops: 900 }],
    marches: [{ facts: { settleReady: true }, dest: { p: 1, q: 1 } }, { facts: { settleReady: false }, dest: { p: 0, q: 0 } }],
    compose: { origin: { p: 2, q: 0 }, sending: false },
  };
  const items = hud.attentionItems(FS);
  assert.deepEqual(items.map(x => x.kind), ['incoming', 'settle', 'draft', 'full']);
  assert.deepEqual([items[1].p, items[1].q, items[1].tab], [1, 1, 'marches']);
  assert.equal(items[3].tab, 'holding');
  setLang('ja');
  // (hud-4, UX design 11.13: every number is a turn's; a place is said by its name; 精算 is "collect the result")
  assert.equal(hud.attentionText(items), '来襲 ターン 44 · ほか 3', 'the first item named, then how many more');
  assert.equal(items[0].text, 'ターン 44 に、ラマールの町へ敵が来るかもしれません', 'the village by its name, the turn by its number');
  assert.deepEqual([items[1].short, items[1].text], ['進軍の結果', 'アステル方面・第2輪の州への進軍の結果を受け取れます']);
  assert.deepEqual([items[2].short, items[2].text], ['書きかけの命令', '書きかけの進軍の命令が、まだ送られていません']);
  for (const x of items) assert.doesNotMatch(`${x.short} ${x.text}`, /第\d+鐘|州 -?\d|精算|編成中の進軍/, x.kind);
  assert.equal(hud.attentionText([]), null);
  FS.compose.sending = true;
  assert.ok(!hud.attentionItems(FS).some(x => x.kind === 'draft'), 'a march being sent is not a draft');
});

test('active holding: the chosen index, else the first', () => {
  const a = holding(1, 1), b = holding(2, 2);
  assert.equal(hud.activeHolding({ holdings: [a, b] }), a);
  assert.equal(hud.activeHolding({ holdings: [a, b], activeHolding: 1 }), b);
  assert.equal(hud.activeHolding({ holdings: [a], activeHolding: 4 }), a);
  assert.equal(hud.activeHolding({ holdings: [] }), null);
});

// Rewritten with the redesign (UX design section 6): the left rail became the village plate with at most two
// to-do lines above it; the action tiles are the dock (screens/shell.mjs, web-frontier-shell.test.mjs).
// Rewritten again in wave 2 (UX design 11.11: ONE "next thing" signal): the to-do lines wait behind a count —
// a tab on the plate that opens the list (one plaque, a medallion per kind) — and the one prompt is `nextThing`:
// the guide's step while the guide runs (an attack that may come goes first), then the most pressing item.
test('the village plate, the to-do lines behind their count, and the one next thing', () => {
  setLang('ja');
  const FS = { mode: 'play', tab: 'holding', citizen: { faction: 0 }, holdings: [holding()], chain: { now: () => 0 }, land: { stage: 'provisional' },
    incoming: [{ bell: 44, holding: { p: 2, q: 0 }, hosts: 1, troops: 100 }], marches: [{ facts: { settleReady: true }, dest: { p: 1, q: 1 } }] };
  const out = [hud.renderRail(FS)].flat(Infinity).map(String).join('');
  assert.match(out, /class="plate plate-warned"/);
  assert.match(out, /<button type="button" class="plate-main" data-act="home" aria-label="[^"]+へ移動"/, 'the plate is one press home');
  assert.match(out, /来襲の恐れ/);
  assert.match(out, /class="plate-tag">仮</, 'a village that is not final yet carries the tag');
  // at rest: the tab alone — "this turn" with the bell and the count; no line stands on the map
  assert.match(out, /<button type="button" class="todo-tab" data-act="todo-toggle" aria-expanded="false" aria-controls="todo-list"><svg[^>]*><use href="art\/ui\/icons\.svg#bell"\/><\/svg><span>このターンにやること<\/span><span class="todo-n">3<\/span>/, 'the heading reads "this turn" with the bell and counts the items');
  assert.equal((out.match(/data-act="attn-go"/g) ?? []).length, 0, 'the lines wait behind the count');
  // opened: one list of at most TODO_LINES rows, a medallion with the kind's mark on each
  const open = [hud.renderRail(FS, { todoOpen: true })].flat(Infinity).map(String).join('');
  assert.match(open, /class="todo todo-open"[\s\S]*aria-expanded="true"/);
  assert.equal((open.match(/data-act="attn-go"/g) ?? []).length, 3);
  assert.ok(hud.TODO_LINES >= 3 && hud.TODO_LINES <= 6);
  assert.match(open, /data-act="attn-go" data-i="0"><span class="todo-medal"><svg class="ic todo-ic"[^>]*><use href="art\/ui\/icons\.svg#alert"\/>/, 'a mark per kind, from the sprite');
  assert.doesNotMatch(out + open, /区画|data-act="tab"/, 'no site number and no action tiles on the plate');
  // the one next thing: an attack that may come first; else the guide's step while the guide runs; else the first item
  const guide = { n: 4, total: 7, title: '最初の斥候', text: '斥候を訓練して…', go: { act: 'ob-go', data: {}, label: '村と軍勢を見る' } };
  const urgent = hud.nextThing(FS, { guide });
  assert.deepEqual([urgent.kind, urgent.act, urgent.item, urgent.more], ['todo', 'attn', 'incoming', 2]);
  const calm = { ...FS, incoming: [] };
  const step = hud.nextThing(calm, { guide });
  assert.deepEqual([step.kind, step.kicker, step.title, step.label, step.act], ['guide', 'ガイド 4/7', '最初の斥候', '村と軍勢を見る', 'ob-go']);
  assert.equal(hud.nextThing(calm, { guide: { ...guide, go: null } }).act, 'guide-open', 'a step with nothing to press opens its steps');
  const after = hud.nextThing(calm, {});
  assert.deepEqual([after.kind, after.act, after.more], ['todo', 'attn', hud.attentionItems(calm).length - 1]);
  assert.equal(hud.nextThing({ mode: 'play', holdings: [], chain: { now: () => 0 } }, {}), null, 'nothing needs the player');
  // on a phone the same stands as a line under the plate: its one press, and for the guide a second button to the steps
  const row = String(hud.renderNextRow(step));
  assert.match(row, /^<div class="next-row next-guide">\s*<button type="button" class="next-row-go" data-act="ob-go"/);
  // (the line says the press, not the step's theme: the theme rides the tooltip and the steps list, 07-HUD-TEXT-FX)
  // (ui-trim-1217, owner r0ze 2026-12-17: no 「ほか 2」 count badge beside the kicker)
  assert.match(row, /<span class="next-row-k"><span class="next-kicker">ガイド 4\/7<\/span><\/span><strong>村と軍勢を見る<\/strong><\/span>(?!<span class="next-row-do">)/);
  assert.doesNotMatch(row, /todo-n|ほか 2/);
  assert.equal(step.short, '村と軍勢を見る');
  assert.match(step.hint, /^最初の斥候 — 斥候を訓練して/);
  assert.match(step.text, /最初の斥候/, 'the control\'s name still carries the whole of it');
  assert.match(row, /class="next-row-steps" data-act="guide-open"/);
  assert.doesNotMatch(String(hud.renderNextRow(after)), /guide-open/);
  assert.equal(hud.renderNextRow(null), '');
  // several villages: a pip each, the active one marked
  const two = [hud.renderPlate({ ...FS, holdings: [holding(), holding(3, 1)], activeHolding: 1, incoming: [] })].flat(Infinity).map(String).join('');
  assert.match(two, /data-act="holding-go" data-i="1" aria-current="true"/);
  assert.match(two, /もう一度押すと次の村/);
  // before a village: where the viewer stands, and the way into the join flow
  // (rewritten with wave 3, UX design 12.3: the plate says "not joined" only once the viewer's record has answered so;
  // until then it says that the record is being read and offers no key)
  const none = String(hud.renderPlate({ mode: 'play', citizen: null, holdings: [], playReady: true }));
  assert.match(none, /まだ国に加わっていません/);
  const asking = String(hud.renderPlate({ mode: 'play', citizen: null, holdings: [] }));
  assert.match(asking, /class="plate plate-load" role="status"/);
  assert.match(asking, /記録を読み込んでいます…/);
  assert.doesNotMatch(asking, /<button|国を選ぶ|加わっていません/, 'no state of the game and no key before the answer');
  assert.match(none, /data-act="join-open">国を選ぶ</);
  const wait = [hud.renderPlate({ mode: 'play', citizen: { faction: 2 }, holdings: [], land: { stage: 'ticket' } })].flat(Infinity).map(String).join('');
  assert.match(wait, /村の申し込みは済んでいます/);
  assert.doesNotMatch(wait, /入植希望/, 'the request is called by its plain name (UX design 11.13)');
  assert.match(wait, /data-act="join-open">様子を見る</);
  assert.equal(hud.renderTodo({ mode: 'play', holdings: [], chain: { now: () => 0 } }), '', 'nothing to do: no heading');
  // the strip's tokens: a drawn icon each, the full number and a short one for the phone strip
  const strip = [hud.renderStrip(hud.resourceModel(holding(), 0))].flat(Infinity).map(String).join('');
  assert.match(strip, /data-act="res-open" data-r="Food" data-res="Food"[^>]*>\s*<svg class="ic res-ic res-c-Food"[^>]*><use href="art\/ui\/icons\.svg#grain"\/>/);
  assert.match(strip, /<span class="res-val">100<\/span><span class="res-short" aria-hidden="true">100<\/span>/);
  assert.match(String(hud.crestSvg(0)), /^<svg class="crest"/);
  assert.doesNotMatch(String(hud.crestSvg(0)), /style=/);
  setLang('en');
  const en = [hud.renderRail(FS)].flat(Infinity).map(String).join('').replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ');
  // (hud-4: the heading says what the list is, "To do this turn"; "This turn" alone named the turn's results card too)
  assert.match(en, /To do this turn/);
  assert.match(en, /Provisional/);
  assert.doesNotMatch(en.replace(/Lamar|ラマール/g, ''), /[぀-ヿ㐀-鿿]/, en);
  setLang('ja');
});

import * as inspect from '../../permutation-server/web/frontier/hud/inspect.mjs';

test('inspector: a tile with a site, hosts and relations; the actions it offers', () => {
  setLang('ja');
  const prov = {
    p: 2, q: 0, relations: 0n, sites: Uint8Array.from([9, 20]), resolveSummary: { bell: 41 },
    siteMirror: [{ state: 1, faction: 2, tier: 1, garrison: 300000, shieldUntilBell: 0 }, { state: 0, faction: 7, tier: 0, garrison: 0, shieldUntilBell: 0 }],
    entries: [{ id: 5n, faction: 2, unit: 0, tile: 9, state: 1, troops: 400000 }, { id: 6n, faction: 2, unit: 0, tile: 3, state: 1, troops: 1 }], camp: { state: 0 },
  };
  const FS = { mode: 'play', citizen: { faction: 0 }, holdings: [], nowBell: 42, land: { stage: 'joined' },
    overviews: new Map([[2, { provinces: [{ p: 2, q: 0, owners: [2, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7], sites: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], clash: true }] }]]),
    provinces: new Map([['2,0', { province: prov }]]), selected: { p: 2, q: 0, idx: 9 } };
  const terrainOf = () => ({ terrain: Array(61).fill(0), sites: [9, 20], names: ['Grassland'] });
  const m = inspect.inspectModel(FS, terrainOf);
  assert.equal(m.tile.terrain, 'Grassland');
  assert.deepEqual([m.tile.site.state, m.tile.site.faction, m.tile.site.garrison], ['holding', 2, 300]);
  assert.deepEqual(m.tile.hosts.map(h => h.troops), [400], 'only the hosts on this tile');
  assert.deepEqual(m.relation, [{ faction: 2, friendly: false }]);
  assert.deepEqual(inspect.inspectActions(FS, m).map(a => a.act), ['battle-play', 'report-open', 'pin-toggle']);
  FS.selected = { p: 2, q: 0, idx: 20 };
  const free = inspect.inspectModel(FS, terrainOf);
  assert.equal(free.tile.site.state, 'free');
  assert.deepEqual(inspect.inspectActions(FS, free).map(a => a.act), ['battle-play', 'report-open', 'pin-toggle'], 'no site picking from the map (owner decision V2)');
  FS.compose = { origin: { p: 2, q: 0 } };
  assert.ok(inspect.inspectActions(FS, free).some(a => a.act === 'dest-from-map'));
  assert.equal(inspect.friendly(1n << 2n, 0, 2), true, 'bit a*8+b marks not hostile');
});

import * as CTRL from '../../permutation-server/web/frontier/controller.mjs';
import { FS as STORE } from '../../permutation-server/web/frontier/fstate.mjs';

test('wantProvince: at most 12 in flight, slots free when a load ends, a stale copy is fetched again once per bell', async () => {
  const pending = [];
  CTRL.useHerald({ province: (p, q) => new Promise(res => pending.push(() => res({ ok: true, bell: 7, province: { p, q } }))) });
  STORE.provinces = new Map();
  let started = 0;
  for (let i = 0; i < 20; i++) if (CTRL.wantProvince(i, 0, () => {}, { now: 0, bell: 7 })) started++;
  assert.equal(started, CTRL.WANT_IN_FLIGHT);
  pending.splice(0).forEach(f => f());
  await new Promise(r => setTimeout(r, 0));
  for (let i = 12; i < 20; i++) CTRL.wantProvince(i, 0, () => {}, { now: 0, bell: 7 });
  pending.splice(0).forEach(f => f());
  await new Promise(r => setTimeout(r, 0));
  assert.equal(STORE.provinces.size, 20, 'past the old 12-province ceiling');
  assert.equal(CTRL.wantProvince(3, 0, () => {}, { now: 1000, bell: 7 }), false, 'fresh for its bell');
  assert.equal(CTRL.wantProvince(3, 0, () => {}, { now: 1000, bell: 8 }), false, 'a new bell, but fetched under 30 s ago');
  assert.equal(CTRL.wantProvince(3, 0, () => {}, { now: CTRL.WANT_REFRESH_MS + 1, bell: 8 }), true, 'stale: fetched again');
  pending.splice(0).forEach(f => f());
  STORE.provinces = new Map();
});

// (workstream 07, workstream 16's §29.32: a Province whose read fails never enters FS.provinces, so the refresh interval
// was skipped and each finished load's redraw asked for it again at once — hundreds of requests a minute for a 404)
test('wantProvince: a Province whose read failed is not asked for again within WANT_REFRESH_MS, and is after it', async () => {
  let asked = 0;
  CTRL.useHerald({ province: async () => { asked++; return { ok: false, code: 'NotFound' }; } });
  STORE.provinces = new Map();
  assert.equal(CTRL.wantProvince(40, 1, () => {}, { now: 0, bell: 7 }), true, 'first asked');
  await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0));
  assert.equal(STORE.provinces.has('40,1'), false, 'the failed read stored nothing');
  assert.equal(CTRL.wantProvince(40, 1, () => {}, { now: 1000, bell: 7 }), false, 'not again at once (the redraw after the failure)');
  assert.equal(CTRL.wantProvince(40, 1, () => {}, { now: CTRL.WANT_REFRESH_MS - 1, bell: 8 }), false, 'not within the interval, even at a new bell');
  assert.equal(CTRL.wantProvince(40, 1, () => {}, { now: CTRL.WANT_REFRESH_MS + 1, bell: 8 }), true, 'asked again after it');
  await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0));
  assert.equal(asked, 2);
  STORE.provinces = new Map();
});

import * as FEED from '../../permutation-server/web/frontier/hud/feed.mjs';

test('feed: changes between two polls become notifications; a turned bell folds into a summary; nothing at first sight', () => {
  setLang('ja');
  const base = { nowBell: 40, chain: { now: () => 0 }, holdings: [{ p: 2, q: 0, site: 3, state: 1, tier: 0, queue: [] }], incoming: [], chronicle: [],
    marches: [{ entry: { host: '7', arriveBell: 41 }, dest: { p: 3, q: 0 }, facts: { pipeline: 'open', slotPresent: false, settleReady: false } }] };
  const s0 = FEED.snapshot(base);
  assert.deepEqual(FEED.diffFeed(null, s0), [], 'the first snapshot is not news');
  const next = { ...base, nowBell: 41, holdings: [{ ...base.holdings[0], state: 2, queue: [{ kind: 1, doneAt: 1n }] }], chain: { now: () => 10 },
    // (lane6: the CLASH record of the march's own arrival too — without a record of it no battle is claimed)
    incoming: [{ bell: 43, holding: { p: 2, q: 0 } }], chronicle: [{ record: { name: 'CLASH', p: 2, q: 0, bell: 40 } }, { record: { name: 'CLASH', p: 3, q: 0, bell: 41 } }],
    marches: [{ entry: { host: '7', arriveBell: 41 }, dest: { p: 3, q: 0 }, facts: { pipeline: 'resolved', slotPresent: true, settleReady: true } }] };
  const items = FEED.diffFeed(s0, FEED.snapshot(next));
  assert.deepEqual(items.map(x => x.kind).sort(), ['battle', 'battle', 'build', 'holding', 'incoming', 'march', 'march']);
  const res = items.find(x => x.id.startsWith('rs:'));
  assert.deepEqual(res.battle, { p: 3, q: 0, bell: 41 }, 'a resolved march offers its battle');
  let feed = FEED.pushFeed([], items, 1000);
  feed = FEED.pushFeed(feed, items, 2000);
  assert.equal(feed.length, items.length, 'no duplicates');
  const sum = FEED.bellSummary(feed.map(x => ({ ...x, bell: 41 })), 41);
  // the summary's stamp reads "turn" (UX design section 6, turn wording); it read 第41鐘のまとめ
  assert.match(sum.text, /^ターン 41 のまとめ：戦い 2 · 進軍の知らせ 2 · 来襲の恐れ 1 · 完成 1 · 村 1$/);
  assert.equal(FEED.bellSummary([], 41), null);
  // (fix-loop15, LP15-7: a turn whose only line is of a kind the summary names nowhere — a caravan's or a storehouse's
  //  news, kind 's1' — read 「ターン 14 のまとめ：」 / "Turn 183 in brief:" and nothing after the colon)
  const s1Only = [{ id: 'aw:1', kind: 's1', bell: 14, text: 'x' }];
  assert.equal(FEED.bellSummary(s1Only, 14).text, 'ターン 14 のまとめ：知らせ 1');
  const s1Mixed = [...s1Only, { id: 'aw:2', kind: 's1', bell: 14, text: 'y' }, { id: 'bd:1', kind: 'build', bell: 14, text: 'z' }];
  assert.equal(FEED.bellSummary(s1Mixed, 14).text, 'ターン 14 のまとめ：完成 1 · ほかの知らせ 2');
  setLang('en');
  assert.equal(FEED.bellSummary(s1Only, 14).text, 'Turn 14 in brief: 1 update');
  assert.equal(FEED.bellSummary(s1Mixed, 14).text, 'Turn 14 in brief: 1 built · 2 other updates');
  setLang('ja');
  for (const kind of ['s1', 'anything-new']) assert.doesNotMatch(FEED.bellSummary([{ id: 'q', kind, bell: 3, text: 'x' }], 3).text, /：$/, `a ${kind} line is counted`);
  const toasts = [FEED.renderToasts(feed, { now: 1500 })].flat(Infinity).map(String).join('');
  assert.equal((toasts.match(/class="toast /g) ?? []).length, FEED.TOAST_MAX);
  assert.match(toasts, /data-act="feed-dismiss"/);
  assert.match(toasts, /<span class="toast-stamp"><svg class="ic"[^>]*><use href="art\/ui\/icons\.svg#bell"\/><\/svg>ターン 41<\/span>/, 'a toast carries its turn, with the bell');
  assert.equal([FEED.renderToasts(feed, { now: 1000 + FEED.TOAST_MS + 1 })].flat(Infinity).join(''), '', 'toasts expire into the list');
  // (integration of wave 5, found with the sample world: the program logs a CLASH for every resolved turn with
  // arrivals. With `engagements` 0 nobody fought: it is told as an arrival and offers no battle; the viewer's own
  // arrival there is one line, not two)
  const quiet = { ...next, chronicle: [{ record: { name: 'CLASH', p: 2, q: 0, bell: 40, engagements: 0 } }, { record: { name: 'CLASH', p: 3, q: 0, bell: 41, engagements: 0 } }] };
  const told = FEED.diffFeed(s0, FEED.snapshot(quiet));
  assert.deepEqual(told.filter(x => x.kind === 'battle'), [], 'no battle is announced');
  assert.equal(told.find(x => x.id.startsWith('rs:')).battle, undefined, 'the viewer\'s own arrival offers no battle');
  assert.match(told.find(x => x.id.startsWith('rs:')).text, /に着きました。戦いはありませんでした（ターン 41 の到着）$/);
  assert.match(told.find(x => x.id.startsWith('cl:')).text, /に軍勢が着きました。戦いはありませんでした（ターン 40）$/);
  assert.equal(told.filter(x => x.id.startsWith('cl:')).length, 1, 'the clash of the viewer\'s own arrival is not told twice');
  // a march's place keeps the name it had before its turn was resolved (a camp that this clash cleared is still "the camp")
  const named = FEED.diffFeed({ ...s0, marches: new Map([...s0.marches].map(([k, m]) => [k, { ...m, destName: '野営地' }])) }, FEED.snapshot(next));
  assert.match(named.find(x => x.id.startsWith('rs:')).text, /^野営地の衝突が決着しました/);
  // (found in the play-through of wave 5) what a march has once been seen to be stays so: the herald's per-turn files
  // come and go, and "its seal was opened" was told a second time two turns later, beside the clash
  const open1 = FEED.snapshot({ ...base, nowBell: 41, marches: [{ entry: { host: '7', arriveBell: 41 }, dest: { p: 3, q: 0 }, facts: { pipeline: 'revealing', slotPresent: true } }] }, 0, s0);
  assert.equal(FEED.diffFeed(s0, open1).filter(x => x.id.startsWith('rv:')).length, 1);
  const gone = FEED.snapshot({ ...base, nowBell: 42, marches: [{ entry: { host: '7', arriveBell: 41 }, dest: { p: 3, q: 0 }, facts: { pipeline: 'resolving', slotPresent: false } }] }, 0, open1);
  assert.equal(gone.marches.get('7').revealed, true, 'the seal stays open in what the feed compares');
  const back = FEED.snapshot({ ...base, nowBell: 43, marches: [{ entry: { host: '7', arriveBell: 41 }, dest: { p: 3, q: 0 }, facts: { pipeline: 'resolved', slotPresent: true } }] }, 0, gone);
  assert.deepEqual(FEED.diffFeed(gone, back).map(x => x.id.slice(0, 3)), ['rs:'], 'the seal is not told again');
  // the place keeps the name it had while the arrival turn had not ended; a later march of the same host starts afresh
  const kept = FEED.snapshot({ ...base, nowBell: 43, marches: base.marches }, 0, { ...s0, marches: new Map([['7', { ...s0.marches.get('7'), destName: '野営地' }]]) });
  assert.equal(kept.marches.get('7').destName, '野営地');
  const again = FEED.snapshot({ ...base, nowBell: 43, marches: [{ entry: { host: '7', arriveBell: 45 }, dest: { p: 3, q: 0 }, facts: { pipeline: 'open' } }] }, 0, { ...back, marches: new Map([['7', { ...back.marches.get('7'), destName: '野営地' }]]) });
  assert.equal(again.marches.get('7').destName, null);
  assert.equal(again.marches.get('7').revealed, false);
  assert.equal(again.marches.get('7').pipeline, 'open');
  // an arrival of others that nobody fought is kept in the list, not raised as a card over the map
  const others = told.find(x => x.id.startsWith('cl:'));
  assert.equal(others.quiet, true);
  assert.deepEqual(FEED.liveToasts(FEED.pushFeed([], [others, { id: 'x', kind: 'build', text: 'x' }], 1000), { now: 1000 }).map(x => x.id), ['x']);
  assert.equal(FEED.bellSummary([others], others.bell).quiet, true, 'a turn of quiet lines alone is summed up quietly');
  // an exploration's result is told once, from the viewer's own EXPLORE_RESULT record (another's is not; an old one is the log being read up)
  const mineOnly = { ...next, isMine: r => String(r.host_id) === '7' };
  const res0 = FEED.snapshot({ ...mineOnly, chronicle: [] });
  const res1 = FEED.snapshot({ ...mineOnly, chronicle: [{ record: { name: 'EXPLORE_RESULT', host_id: 7n, bell: 40, works: 8 } }, { record: { name: 'EXPLORE_RESULT', host_id: 9n, bell: 40, works: 4 } }, { record: { name: 'EXPLORE_RESULT', host_id: 7n, bell: 30, works: 4 } }, { record: { name: 'EXPLORE_RESULT', host_id: 7n, bell: 41, works: 0 } }] });
  const results = FEED.diffFeed(res0, res1).filter(x => x.kind === 'explore');
  assert.deepEqual(results.map(x => x.text), ['探索の結果が出ました：功績 +8', '探索の結果が出ました：今回は功績がありませんでした']);
  assert.deepEqual(FEED.diffFeed(res1, res1).filter(x => x.kind === 'explore'), []);
  assert.match(FEED.bellSummary(results, results[0].bell).text, /探索の結果 2/);
  assert.equal(FEED.bellSummary([others, { id: 'x', kind: 'build', bell: others.bell, text: 'x' }], others.bell).quiet, undefined);
});

import * as MC from '../../permutation-server/web/frontier/hud/marchcard.mjs';

test('march card: the route as hexes, the defenders frozen at the destination, a guide word from the ratio', () => {
  setLang('ja');
  const c = { origin: { p: 2, q: 0 }, host: { tile: 30, troops: 600 }, route: { dirs: [0, 0, 5] } };
  const hx = MC.routeHexes(c);
  assert.equal(hx.length, 4);
  assert.deepEqual([hx[3].q - hx[0].q, hx[3].r - hx[0].r], [2, 1], 'two steps east, one south-east (fgeo DIRECTIONS)');
  const prov = { sites: Uint8Array.from([32]), siteMirror: [{ state: 1, faction: 2, garrison: 100_000 }], camp: { state: 1, tile: 32, troops: 50 },
    entries: [{ state: 1, tile: 32, faction: 2, troops: 200_000 }, { state: 1, tile: 32, faction: 0, troops: 900_000 }, { state: 1, tile: 5, faction: 2, troops: 1 }] };
  const FS = { citizen: { faction: 0 }, provinces: new Map([['2,0', { province: prov }]]) };
  const d = MC.defendersAt(FS, { p: 2, q: 0, tile: 32 });
  assert.deepEqual([d.residents.map(r => r.troops), d.garrison, d.camp, d.total], [[200], 100, 50, 350], 'other factions only, on that tile');
  assert.equal(MC.oddsWord(800, 350).id, 'strong');
  assert.equal(MC.oddsWord(350, 350).id, 'even');
  assert.equal(MC.oddsWord(100, 350).id, 'bad');
  assert.equal(MC.oddsWord(100, 0).id, 'free');
});

import * as I from '../../permutation-server/web/frontier/people/identity.mjs';
import * as MINI from '../../permutation-server/web/frontier/hud/minimap.mjs';
import * as SEARCH from '../../permutation-server/web/frontier/hud/search.mjs';

test('minimap: the majority holder of a province, a frame that maps world and minimap both ways', () => {
  assert.equal(MINI.majority({ owners: [2, 2, 1, 7, 7, 7, 7, 7, 7, 7, 7, 7], sites: [1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0] }), 2);
  assert.equal(MINI.majority({ owners: Array(12).fill(7), sites: Array(12).fill(0) }), null);
  const fr = MINI.frameOf(4, 188);
  const p = fr.toPx(123, -45), w = fr.toWorld(p.x, p.y);
  assert.ok(Math.abs(w.x - 123) < 1e-6 && Math.abs(w.y + 45) < 1e-6);
  assert.deepEqual(fr.toPx(0, 0), { x: 94, y: 94 }, 'the lattice origin, province (0, 0), in the middle of the minimap frame');
  assert.deepEqual(MINI.LENSES, ['realm', 'war', 'land', 'settle']);
});

test('map search: a province by coordinates, a faction by name, a lord by derived name', () => {
  setLang('ja');
  const recs = new Map([['3,0', { p: 3, q: 0, owners: [2, 2, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7], sites: [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }]]);
  assert.deepEqual(SEARCH.searchMap('州 3,0', { recs }).map(x => [x.kind, x.p, x.q]), [['province', 3, 0]]);
  assert.deepEqual(SEARCH.searchMap('province 3，0', { recs }).length, 1);
  assert.deepEqual(SEARCH.searchMap('9,9', { recs }), [], 'a province not open is not found');
  const roster = { entries: () => [{ p: 3, q: 0, site: 1, tag: 9n, tier: 0 }] };
  const name = I.displayName(I.identityOf(9n), { language: 'en' });
  const hit = SEARCH.searchMap(name.slice(0, 4), { recs, roster, sitesOf: () => [5, 12] });
  assert.equal(hit[0].kind, 'lord');
  assert.equal(hit[0].tile, 12);
});
