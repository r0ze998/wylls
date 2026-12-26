// THE NEXT-STEP BUTTON RECOMMENDS ONLY WHAT CAN BE ORDERED NOW (lane 6, playtest problem 2 of 2026-12-26, twelve whole matches
// on the page: on 620 of 914 turns what it asked for could not be done — "Build a Library" refused 90 times of 90, a march of
// tired hosts, a pact card with every button grey, a card opened behind another one).
//   - the world's advice (liveworld.mjs `advice`, tested against the world in web-frontier-demo-lane6-advice.test.mjs) decides:
//     a step whose order would be refused is passed over;
//   - when nothing is left, the button says what comes next, in how many turns and why, in both languages;
//   - "X is close to winning" and "X betrayed you" only with an answer to give;
//   - the same suggestion does not stand first for five turns;
//   - the goal card's start buttons are greyed with their turns and reason instead of being refused.
// Keyless: the keyless viewer, no server, no browser (what a press does on the page is demo/war-next-check.mjs's).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHeadlessMatch } from '../mcp/headless-match.mjs';
import { adviceOf } from '../demo/src/demoadvice.mjs';
import { createGuess } from '../demo/src/guesspin.mjs';
import { openGap, ordersBackOf, startCan, startGoalHud, startRow, TEXT } from '../demo/src/goalhud.mjs';
import * as N from '../demo/src/nextbtn.mjs';
import { pactCardModel } from '../demo/src/warpact-hud.mjs';
import { setTurnTerms, setWarLeft } from '../../permutation-server/web/frontier/clock.mjs';
import { failureText, setOrdersBack } from '../../permutation-server/web/frontier/fi18n.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'], name = n => NAMES[n] ?? String(n);
let seq = 0;
const step = async (port, orders = []) => { const T = port.state().match.turn; return port.submit({ requestId: `lane6-next-${String(++seq).padStart(6, '0')}`, turn: T, orders, commit: true }); };
const build = (item, o = {}) => ({ item, ok: false, turns: 5, why: 'queue', res: null, ...o });
/** An advice in which nothing can be ordered, changed by `o`. */
const none = (o = {}) => ({ turn: 100, left: 50, builds: [0, 1, 2, 3, 4, 5, 6, 7].map(i => build(i)), queue: { free: false, turns: 5 }, train: { ok: false, n: 0, turns: 7, why: 'stores', res: 3 }, muster: { ok: false, n: 0, unit: 0 }, march: { ok: false, host: '7', turns: 4, why: 'stamina', hosts: 1 }, hosts: { 7: { ok: false, turns: 4, why: 'stamina' } }, ...o });
const G = { posted: 95, turn: 100, player: 2, castles: [], war: { T: 5, rules: {} } };
const page = (x = {}) => ({ joined: true, items: [], paths: [], guess: null, secsLeft: 7, name, ...x });
const ids = steps => steps.map(s => s.id);
const GUIDES = {
  build: { guide: { act: 'ob-go', data: {}, short: 'Open the build list' }, guideKind: 'build' },
  train: { guide: { act: 'ob-go', data: {}, short: 'Train a new host for the castle' }, guideKind: 'train' },
  muster: { guide: { act: 'ob-go', data: {}, short: 'Form a host' }, guideKind: 'muster' },
  march: { guide: { act: 'compose', data: { host: '7', stay: 'map' }, short: 'Choose land to march to' } },
  ready: { guide: { act: 'tab', data: { tab: 'hosts' }, short: "Check your host's readiness" } },
  troops: { guide: { act: 'tab', data: { tab: 'holding' }, short: 'Prepare troops in my village' } },
};
const ITEMS = [{ kind: 'build', short: 'Build queue empty', p: 0, q: 0 }, { kind: 'muster', short: 'Troops to form 100', p: 0, q: 0 }, { kind: 'idle', short: 'Hosts ready to march 1', p: 0, q: 0, host: '7' }, { kind: 'draft', short: 'Unsent order', p: 0, q: 0 }];
const PATHS = [{ dg: 'start', path: 'science', text: 'Build a Library (best tile)' }, { dg: 'start', path: 'economy', text: 'Build a Lumber camp or Quarry' }];

test('nothing can be ordered: every step that asks for an order is passed over, and the button says when the guide\'s own step can be done, and why', () => {
  for (const [k, says] of [['build', ['Next build in 5 turns (queue full)', '次の建設まであと5ターン（列が満杯）']], ['train', ['Next training in 7 turns (needs ore)', '次の訓練まであと7ターン（鉱石不足）']], ['march', ['Next march in 4 turns (stamina low)', '次の進軍まであと4ターン（体力不足）']], ['ready', ['Next march in 4 turns (stamina low)', '次の進軍まであと4ターン（体力不足）']], ['troops', ['Next training in 7 turns (needs ore)', '次の訓練まであと7ターン（鉱石不足）']]]) {
    const s = N.nextSteps(G, page({ ...GUIDES[k], items: ITEMS, paths: PATHS, draftHost: '7', advice: none() }));
    assert.deepEqual(ids(s).map(x => x.split(':')[0]), ['wait', 'watch'], `${k}: ${ids(s)}`);
    assert.deepEqual([s[0].label.en, s[0].label.ja, s[0].kind, s[0].open], [says[0], says[1], 'watch', { do: 'home' }], k);
    assert.equal(N.moreOf(s), 0, 'nothing is waiting');
  }
  // without the guide: what comes soonest
  assert.equal(N.nextSteps(G, page({ advice: none() }))[0].label.en, 'Next march in 4 turns (stamina low)');
  assert.equal(N.nextSteps(G, page({ advice: none({ march: { ok: false, host: '7', turns: 9, why: 'road', hosts: 0 }, hosts: {} }) }))[0].label.en, 'Next build in 5 turns (queue full)');
  assert.deepEqual(Object.values(N.nextSteps(G, page({ ...GUIDES.ready, advice: none({ march: { ok: false, host: '7', turns: 9, why: 'road', hosts: 0 }, hosts: {} }) }))[0].label), ['Your host arrives in 9 turns', '軍勢の到着まであと9ターン']);
  // nothing before the end of the match: only the clock
  const never = none({ builds: [0, 5].map(i => build(i, { turns: null })), train: { ok: false, n: 0, turns: null, why: 'stores', res: 3 }, march: { ok: false, host: null, turns: null, why: 'none', hosts: 0 }, hosts: {} });
  assert.deepEqual(ids(N.nextSteps(G, page({ ...GUIDES.troops, advice: never }))), ['watch']);
  // a world without the advice (an older one): nothing is passed over, as before
  assert.deepEqual(ids(N.nextSteps(G, page({ ...GUIDES.march, items: ITEMS, paths: PATHS }))).slice(0, 2), ['guide:compose:Choose land to march to', 'item:build:0,0']);
});

test('what can be ordered is asked for as before, in r0ze\'s order; a march that can be sent comes before what would put it away', () => {
  const can = o => none({ march: { ok: true, host: '7', turns: 0, why: null, hosts: 1 }, hosts: { 7: { ok: true, turns: 0, why: null } }, ...o });
  assert.deepEqual(ids(N.nextSteps(G, page({ ...GUIDES.march, items: ITEMS.slice(0, 3), advice: can() }))), ['guide:compose:Choose land to march to', 'item:idle:0,0', 'wait:build', 'watch']);
  assert.equal(ids(N.nextSteps(G, page({ ...GUIDES.march, items: ITEMS, draftHost: '7', advice: can() })))[0], 'item:draft:0,0');
  assert.equal(ids(N.nextSteps(G, page({ ...GUIDES.march, items: ITEMS, draftHost: '8', advice: can({ hosts: { 7: { ok: true, turns: 0, why: null }, 8: { ok: false, turns: 3, why: 'resting' } } }) })))[0], 'guide:compose:Choose land to march to', 'the march being written is of a host that cannot leave');
  // a Library that can be paid for; a Lumber camp but no Quarry
  const paths = a => ids(N.nextSteps(G, page({ paths: PATHS, advice: a }))).filter(x => x.startsWith('path'));
  assert.deepEqual(paths(none({ builds: [build(5, { ok: true, turns: 0 })] })), ['path:science:start']);
  assert.deepEqual(paths(none({ builds: [build(1, { ok: true, turns: 0 }), build(5)] })), ['path:economy:start']);
  // a slot of the building queue free beside a building under way, stores for a host: an idle village, though no to-do item says so
  const idle = N.nextSteps(G, page({ holding: 1, advice: none({ builds: [build(0, { ok: true, turns: 0 })], queue: { free: true, turns: 0 }, train: { ok: true, n: 300, turns: 0, why: null, res: null } }) }));
  assert.deepEqual(idle.slice(0, 2).map(s => [s.kind, s.label.en, s.label.ja, s.open]), [['village', 'Build: a slot is free', '建物を建てる（空きあり）', { do: 'act', act: 'village-build', data: {} }], ['village', 'Train 300 troops', '300兵を訓練する', { do: 'act', act: 'next-army', data: { holding: 1 } }]]);
  // … asked once: not beside the guide's or the to-do list's own words for it
  const both = N.nextSteps(G, page({ ...GUIDES.build, items: ITEMS, advice: none({ builds: [build(0, { ok: true, turns: 0 })], queue: { free: true, turns: 0 }, train: { ok: true, n: 300, turns: 0, why: null, res: null }, muster: { ok: true, n: 100, unit: 0 } }) }));
  assert.deepEqual(ids(both).filter(x => x.startsWith('order')), []);
});

// (a whole match on the built page, 2026-12-26: "1 host ready" opened the host's bar, whose March asks for "a place on the map" and
//  names none: on 27 of 75 turns there was nothing to press. The guide's "Choose land to march to" opens the order card with the
//  castles and camps near the host by name)
test('"hosts ready" opens the order card of the strongest host that can leave, where the places near it stand by name', () => {
  const idle = [{ ...ITEMS[2], host: '3' }], hosts = { 3: { ok: false, turns: 4, why: 'stamina' }, 7: { ok: true, turns: 0, why: null } };
  const s = N.nextSteps(G, page({ items: idle, advice: none({ march: { ok: true, host: '7', turns: 0, why: null, hosts: 2 }, hosts }) })).find(x => x.sub === 'idle');
  assert.deepEqual([s.id, s.label.en, s.open, s.target], ['item:idle:0,0', 'Hosts ready to march 1', { do: 'act', act: 'compose', data: { host: '7', stay: 'map' } }, { card: 'march' }]);
  assert.ok(N.OPENERS.includes('compose') && N.OPENERS.includes('sel-open'), 'they open the card and send nothing');
  // a march being written opens at its card again — its to-do item's own press went to the Marches tab, one "Continue the order" short of it
  const [d] = N.nextSteps(G, page({ items: ITEMS, draftHost: '7', advice: none({ march: { ok: true, host: '7', turns: 0, why: null, hosts: 2 }, hosts }) }));
  assert.deepEqual([d.id, d.sub, d.open], ['item:draft:0,0', 'draft', { do: 'act', act: 'sel-open', data: {} }]);
  // … and of either card the named places come into sight: the runner brings their heading to the top of the part that scrolls, once it is drawn
  const src = readFileSync(new URL('../demo/src/nextbtn.mjs', import.meta.url), 'utf8');
  assert.match(src, /if \(o\.act === 'compose' \|\| o\.act === 'sel-open'\) focusSoon\('#panel \.quick-dest button', false\);/);
  assert.match(src, /const list = el\.closest\?\.\('\.quick-dest'\), box = list\?\.closest\('\[data-scroll\]'\);/);
  // without the advice (an older world, or its part not fetched yet): the item's own host in hand, as before
  assert.deepEqual(N.nextSteps(G, page({ items: idle })).find(x => x.sub === 'idle').open, { do: 'attn', kind: 'idle', p: 0, q: 0, i: 0 });
});

test('the page\'s orders are used up: nothing that needs one is asked for, the button says so, and what needs none stays (EN + JA)', () => {
  const spent = o => none({ builds: [0, 5].map(i => build(i, { turns: null, why: 'orders' })), train: { ok: false, n: 0, turns: null, why: 'orders', res: null }, march: { ok: false, host: null, turns: null, why: 'orders', hosts: 3 }, hosts: { 7: { ok: false, turns: null, why: 'orders' } }, sends: { left: 0, turns: null }, ...o });
  for (const k of Object.keys(GUIDES)) {
    const s = N.nextSteps(G, page({ ...GUIDES[k], items: ITEMS, paths: PATHS, draftHost: '7', holding: 1, advice: spent() }));
    assert.deepEqual(ids(s), ['wait:orders', 'watch'], k);
    assert.deepEqual([s[0].label, s[0].kind, s[0].open], [{ en: 'No actions left to send in this war', ja: 'この戦争で送れる操作は、もうありません' }, 'watch', { do: 'home' }]);
  }
  // science, caravans and votes go another way: they are still asked for first
  const paths = [{ dg: 'sci', path: 'science', text: 'Contribute 6' }, { dg: 'eco', path: 'economy', text: 'Send caravan' }];
  assert.deepEqual(ids(N.nextSteps(G, page({ paths, advice: spent() }))), ['path:science:sci', 'path:economy:eco', 'wait:orders', 'watch']);
  // (some left: as always)
  assert.ok(!ids(N.nextSteps(G, page({ advice: none({ sends: { left: 1, turns: null } }) }))).includes('wait:orders'));
  // a host on the road still arrives
  assert.deepEqual(ids(N.nextSteps(G, page({ advice: spent({ march: { ok: false, host: '9', turns: 3, why: 'road', hosts: 0 }, hosts: {} }) }))), ['wait:orders', 'wait:road', 'watch']);
  // a game day that turns before the match is over: how long, and why
  assert.equal(N.nextSteps(G, page({ advice: none({ builds: [build(0, { turns: 3, why: 'orders' })], march: { ok: false, host: null, turns: null, why: 'orders', hosts: 0 }, hosts: {}, train: { ok: false, n: 0, turns: 3, why: 'orders', res: null }, sends: { left: 0, turns: 3 } }) }))[0].label.en, 'Next build in 3 turns (order limit)');
  for (const l of ['en', 'ja']) assert.ok(N.NEXT_TEXT[l].spent.length <= (l === 'ja' ? 20 : 38), N.NEXT_TEXT[l].spent);
});

test('a refused order says the truth in the War: no more come in this match; elsewhere the next game day, as before (EN + JA)', () => {
  const r = { ok: false, code: 'QuotaExceeded', turns: 101 };
  try {
    setTurnTerms(true); setWarLeft(() => 17);
    assert.equal(failureText(r), 'この戦争で送れる操作の回数を使い切りました。科学・隊商・協定・投票は、まだできます。');
    setLang('en');
    assert.equal(failureText(r), 'You have used up the actions you can send in this war. Science, caravans, pacts and votes still work.');
    const day = 'You have used up the actions you can send today. You can send more when the game day rolls over.';
    assert.equal(failureText({ ...r, turns: 9 }), day, 'a day that turns within the war');
    assert.equal(failureText({ ok: false, code: 'QuotaExceeded' }), day, 'a relay that says no turns');
    setTurnTerms(false);
    assert.equal(failureText(r), day, 'no war');
  } finally { setTurnTerms(false); setWarLeft(() => null); setLang('ja'); }
});

test('a refused march says it too: its answer comes without the turns, so the page asks what the relay last said of its allowance', () => {
  // (seen on the built page, 2026-12-26: "Not sent yet. … You can send more when the game day rolls over." on the order card, of a war the day outlasts)
  const G = 1_700_000_000, FS = { quota: { left: 0, resetsAt: G + 86_400 }, clock: { genesisTs: G }, nowBell: 95 };
  assert.equal(ordersBackOf(FS), 49, 'the game day has 144 turns');
  for (const no of [null, {}, { ...FS, quota: null }, { ...FS, quota: { left: 0 } }, { ...FS, clock: null }, { ...FS, nowBell: null }]) assert.equal(ordersBackOf(no), null, JSON.stringify(no));
  const march = { ok: false, step: 'sent', code: 'QuotaExceeded', error: 'used up', attempts: 1 }, war = 'この戦争で送れる操作の回数を使い切りました。科学・隊商・協定・投票は、まだできます。', day = '今日送れる操作の回数を使い切りました。ゲーム内の日付が変わると、また送れます。';
  try {
    setTurnTerms(true); setWarLeft(() => 23);
    assert.equal(failureText(march), day, 'a page that was told nothing');
    setOrdersBack(() => ordersBackOf(FS));
    assert.equal(failureText(march), war);
    assert.equal(failureText({ ...march, turns: 9 }), day, 'the answer\'s own turns come first');
    setWarLeft(() => 60);
    assert.equal(failureText(march), day, 'a day that turns within the war');
    setWarLeft(() => 23); setTurnTerms(false);
    assert.equal(failureText(march), day, 'no war');
  } finally { setTurnTerms(false); setWarLeft(() => null); setOrdersBack(() => null); }
  // the demo's page tells it, and nothing else does
  assert.match(readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8'), /setOrdersBack\(\(\) => ordersBackOf\(FS\)\);/);
});

test('the words fit a phone\'s two lines in both languages, for every reason', () => {
  // (what holds each order back: the goods are those the buildings and the troops cost)
  const HOLDS = { march: [['stamina'], ['resting'], ['forming']], build: [['queue'], ['stores', 0], ['stores', 1], ['stores', 2], ['stores', 5]], train: [['stores', 0], ['stores', 3], ['stores', 5]], road: [['road']] };
  for (const l of ['en', 'ja']) for (const [what, holds] of Object.entries(HOLDS)) for (const k of [1, 12]) for (const [why, r] of holds) {
    const s = N.NEXT_TEXT[l].wait(what, k, N.NEXT_TEXT[l].why[why]?.(r) ?? '');
    assert.ok(s.length <= (l === 'ja' ? 20 : 38) && !/undefined|null/.test(s), `${s.length}: ${s}`);
  }
  assert.equal(N.NEXT_TEXT.en.wait('march', 1, 'host forming'), 'Next march in 1 turn (host forming)');
});

test('a label\'s tail in brackets is never broken inside: on a phone\'s two lines it goes to the second one whole', () => {
  const html = l => N.buttonHtml([{ id: 'order:build', kind: 'village', label: { en: N.NEXT_TEXT.en.wait('march', 4, 'stamina low'), ja: '建物を建てる（空きあり）' } }], l);
  assert.match(html('ja'), /<span class="nb-t">建物を建てる<span class="nb-p">（空きあり）<\/span><\/span>/);
  assert.match(html('en'), /<span class="nb-t">Next march in 4 turns <span class="nb-p">\(stamina low\)<\/span><\/span>/);
  assert.match(N.buttonHtml([{ id: 'x', kind: 'village', label: { en: 'Open <b>', ja: '建設をひらく' } }], 'en'), /<span class="nb-t">Open &lt;b&gt;<\/span>/, 'nothing in brackets: as before');
  assert.match(readFileSync(new URL('../demo/src/nextbtn.mjs', import.meta.url), 'utf8'), /#war-next \.nb-p\{white-space:nowrap\}/);
});

test('over whole matches: whatever the guide and the to-do list say, the first suggestion that asks for an order is one the world takes', async () => {
  let orders = 0, waits = 0, threats = 0;
  for (const [seed, nation] of [[1, 0], [4, 2], [6, 5]]) {
    const { live, port } = await createHeadlessMatch({ seed, nation });
    for (let k = 0; k < 74 && !live.goal().result; k++) {
      const g = live.goal(), a = live.advice(adviceOf), me = live.summary().me, home = { p: me.village[0], q: me.village[1] }, host = me.hosts.find(h => h.unit < 6)?.id ?? null;
      const dry = (n, d) => live.order(n, { ...d, dry: true }, home).ok === true;
      const takes = { build: () => [0, 1, 2, 3, 4, 5, 6, 7].some(item => dry('Build', { item })), train: () => dry('Train', { unit: 0, n: 100 }), muster: () => me.reserve.some((n, unit) => unit < 6 && n >= 100 && dry('Muster', { unit, troops: Math.min(n, 30000), tile: me.tile })), march: () => a.march.ok, library: () => dry('Build', { item: 5 }), works: () => dry('Build', { item: 1 }) || dry('Build', { item: 2 }) };
      for (const [gk, gx] of Object.entries(GUIDES)) {
        const guide = gx.guide.act === 'compose' ? { ...gx.guide, data: { host, stay: 'map' } } : gx.guide;
        const steps = N.nextSteps(g, page({ ...gx, guide, items: ITEMS.map(x => ({ ...x, host: x.host ? host : undefined })), paths: PATHS, draftHost: k % 2 ? host : null, advice: a, guess: createGuess('persona') }));
        for (const s of steps) {
          const ask = s.id.startsWith('guide') ? { build: 'build', train: 'train', muster: 'muster', march: 'march', ready: 'march', troops: null }[gk] : s.id.startsWith('item') ? { build: 'build', muster: 'muster', idle: 'march', draft: 'march' }[s.sub] : s.id === 'order:build' ? 'build' : s.id === 'order:train' ? 'train' : s.id === 'path:science:start' ? 'library' : s.id === 'path:economy:start' ? 'works' : null;
          if (gk === 'troops' && s.id.startsWith('guide')) { assert.ok(takes.train() || takes.muster(), `T${g.war.T}: ${s.label.en}`); orders++; }
          if (ask) { assert.ok(takes[ask](), `seed ${seed}, T${g.war.T}, guide ${gk}: "${s.label.en}" cannot be ordered: ${JSON.stringify(a[ask] ?? a.builds)}`); orders++; }
          if (s.sub === 'wait') waits++;
          if (s.sub === 'threat') { threats++; assert.ok(s.open.do === 'path' || (g.war.T < 60), `T${g.war.T}: ${s.label.en}`); }
        }
      }
      await step(port, a.muster.ok ? [{ kind: 'muster', unit: a.muster.unit, troops: a.muster.n, tile: me.tile }] : a.train.ok && k % 4 === 0 ? [{ kind: 'train', unit: 0, n: a.train.n }] : a.builds.find(x => x.ok && x.item === k % 6) ? [{ kind: 'build', item: k % 6 }] : []);
      if (a.march.ok && k % 3 === 0) { const c = g.castles.filter(x => x.nation !== nation)[k % 5]; live.testPlay.march(a.march.host, { p: c.p, q: c.q, tile: c.tile }); }
    }
  }
  assert.ok(orders > 1000 && waits > 500 && threats > 0, `${orders} orders asked, ${waits} waits, ${threats} threats`);
});

test('"close to winning" and "betrayed you" only with an answer to give; from T60 no pact can be offered and neither is raised', async () => {
  const { live, port } = await createHeadlessMatch({ seed: 1, nation: 2 });
  let near = null, late = null;
  for (let k = 0; k < 74 && !live.goal().result; k++) {
    const g = live.goal(), steps = N.nextSteps(g, page({ advice: live.advice(adviceOf) })), t = steps.find(s => s.sub === 'threat');
    if (t && !near) near = { g, t };
    if (g.war.T > 60) late = g;
    await step(port);
  }
  assert.ok(near && near.g.war.T < 60 && near.t.open.do === 'pact', 'while an alliance can be offered, a rival about to win is urgent');
  assert.ok(late, 'the match goes on past T60');
  // the same rival, the same danger, no pact any more
  const danger = { ...near.g, war: { ...near.g.war, T: 62 }, turn: near.g.posted + 62 };
  assert.deepEqual(N.nextSteps(danger, page({ advice: null })).filter(s => s.sub === 'threat').map(s => s.id), []);
  // a council vote can still be bought against it: that is the answer, and the button's focus goes to it
  const paths = near.t.id.split(':')[2];
  const council = N.nextSteps(danger, page({ advice: null, counter: near.t.nation })).filter(s => s.sub === 'threat');
  if (paths === 'diplomacy') assert.deepEqual(council.map(s => s.open), [{ do: 'path', sel: `#demo-goal [data-dg="counter"][data-n="${near.t.nation}"]` }]);
  const hit = T => ({ ...near.g, turn: near.g.posted + T, war: { ...near.g.war, T }, pact: { ...near.g.pact, log: [{ kind: 'betray', a: 5, b: 2, bell: near.g.posted + T, pact: 1 }] } });
  assert.equal(N.nextSteps(hit(30), page({})).some(s => s.sub === 'betrayed'), true);
  assert.equal(N.nextSteps(hit(66), page({})).some(s => s.sub === 'betrayed'), N.nextSteps(hit(66), page({})).some(s => s.sub === 'betrayed' && s.nation === 5), 'never without an answer');
});

test('the same suggestion is not first for five turns: it stands behind the others for a while, unless it was followed', () => {
  const S = (id, kind = 'guide', sub) => ({ id, kind, sub }), all = [S('a'), S('b', 'pin'), S('watch', 'watch')];
  const run = (steps, n, followed = () => false) => { const mem = {}, out = []; for (let t = 100; t < 100 + n; t++) out.push(N.standDown(steps, mem, t, followed(t))[0].id); return out.join(' '); };
  assert.equal(run(all, 12), 'a a a a b b b a a a a b');
  assert.equal(run([S('a'), S('watch', 'watch')], 9), 'a a a a watch watch watch a a', 'nothing else to do: the clock');
  assert.equal(run(all, 9, t => t === 102), 'a a a a a a b b b', 'followed on the third turn: counted from there');
  // several readings a turn change nothing; a new match starts anew
  const mem = {};
  for (let t = 100; t < 104; t++) for (let i = 0; i < 12; i++) assert.equal(N.standDown(all, mem, t)[0].id, 'a');
  assert.equal(N.standDown(all, mem, 104)[0].id, 'b');
  assert.equal(N.standDown(all, mem, 3)[0].id, 'a', 'a new match');
  // what ends by itself stands as long as it lasts: an offer, the exile vote, the wait
  for (const x of [S('offer:1', 'urgent', 'offer'), S('vote', 'urgent', 'vote'), S('wait:march', 'watch', 'wait')]) assert.equal(run([x, S('b', 'pin')], 7), Array(7).fill(x.id).join(' '));
  assert.equal(N.moreOf(N.standDown([S('a'), S('watch', 'watch')], { id: 'a', from: 90, back: {} }, 100)), 1, 'what stands behind the clock is still counted');
});

test('the goal card: a start button the world would refuse is greyed, with its turns and its reason (EN + JA)', () => {
  const part = { started: true, known: 0, techs: [{ pledged: 0 }], share: 0, onRoad: 0 };
  const row = (path, a, l) => startRow(path, part, TEXT[l], false, path === 'science', startCan(a, path));
  assert.match(row('science', none({ builds: [build(5, { ok: true, turns: 0 })] }), 'en'), /data-item="5">Build a Library \(best tile\)<\/button><\/p>$/);
  assert.match(row('science', none({ builds: [build(5, { turns: 6, why: 'stores', res: 5 })] }), 'en'), /data-item="5" disabled>Build a Library \(best tile\)<\/button> <span data-dg-start-wait="6">in 6 turns: not enough gold<\/span>/);
  assert.match(row('science', none({ builds: [build(5, { turns: 1 })] }), 'ja'), / disabled>書庫を建てる（いちばん良いマスに）<\/button> <span data-dg-start-wait="1">あと1ターン：建設の列がいっぱいです<\/span>/);
  assert.match(row('science', none({ builds: [build(5, { turns: null, why: 'stores', res: 5 })] }), 'ja'), /この戦争のあいだは建てられません/);
  // the great work names two buildings: the sooner one counts
  assert.deepEqual([startCan(none({ builds: [build(1, { turns: 8 }), build(2, { turns: 3 })] }), 'economy').turns, startCan(none({ builds: [build(1), build(2, { ok: true, turns: 0 })] }), 'economy').ok], [3, true]);
  assert.equal(startCan(null, 'science'), null);
  assert.match(startRow('science', part, TEXT.en, false, true), /data-item="5">Build a Library \(best tile\)<\/button><\/p>$/, 'a world without the advice: as before');
});

test('the pact card: a gift the village cannot pay is greyed with what it has, and is no answer to a betrayal then', async () => {
  const { live, port } = await createHeadlessMatch({ seed: 1, nation: 0 });
  for (let k = 0; k < 12; k++) await step(port);
  const g = structuredClone(live.goal()), of = (food, l = 'en') => pactCardModel({ ...g, diplomacy: { ...g.diplomacy, village: [food, 0, 0] } }, 1, { name, l }).buttons.find(b => b.key === 'gift');
  const cost = of(1_000).body.goods;
  assert.deepEqual([of(cost).ok, of(cost - 1).ok], [true, false]);
  assert.equal(of(37.9).why, `Needs ${cost} food: your village has 37`);
  assert.equal(of(37.9, 'ja').why, `食料が ${cost} 必要です（いま 37）`);
  // the world refuses and takes that gift by the same count: 500 men trained leave too little food, some turns later it is there
  const give = async () => (await live.relay('POST', '/gw/f/sample/pact', { op: 'gift', to: 1, goods: cost })).body;
  const said = () => pactCardModel(live.goal(), 1, { name }).buttons.find(x => x.key === 'gift');
  await step(port, [{ kind: 'train', unit: 0, n: 500 }]);
  assert.equal(said().code, 'NoGoods');
  assert.equal((await give()).code, 'NoGoods');
  for (let k = 0; k < 10 && !said().ok; k++) await step(port);
  assert.equal(said().ok, true);
  assert.equal((await give()).ok, true);
});

/**
 * goalhud.mjs on a stand-in page: a wide screen's left column with lane 5's boxes of 2026-12-26 (1440x900, the village's card
 * and "While you wait" up: 102 px are left above the card), no browser. `hand` the village's card: `press` = its × was pressed.
 * `row` the foot of the row with "Search the map" and "Start over", `handTop` / `rail` where the village's card and "While you wait"
 * stand, `tall` the goal card's whole content, `head` its header.
 */
async function corner({ width = 1440, height = 900, hand = true, panel = null, row = 0, handTop = 190, rail = [408, 773], tall = 700, head = 34, race = true } = {}) {
  const keep = ['setInterval', 'requestAnimationFrame', 'getComputedStyle', 'matchMedia', 'MutationObserver', '__wyllsDemo', 'innerWidth', 'innerHeight'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const frames = [], put = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }), byId = new Map(), S = { hand, panel, closed: 0, focus: [] };
  put('setInterval', () => 1); put('requestAnimationFrame', f => frames.push(f)); put('MutationObserver', undefined); put('innerWidth', width); put('innerHeight', height);
  put('getComputedStyle', () => ({ visibility: 'visible', display: 'block', opacity: '1', top: '112px', marginTop: '0', marginBottom: '0' }));
  put('matchMedia', q => ({ matches: /^\(max-width: (\d+)px\)$/.test(q) && width <= Number(RegExp.$1) }));
  put('__wyllsDemo', { world: async () => null, section: { get: () => null, set() {} } });
  const box = (top, bottom, left = 12, right = 322) => ({ top, bottom, left, right, width: right - left, height: bottom - top });
  const make = tag => {
    const cls = new Set(), vars = new Map(), on = new Map(); let id = '';
    const e = { nodeType: 1, tagName: tag.toUpperCase(), dataset: {}, hidden: false, children: [], isConnected: true, innerHTML: '', textContent: '', scrollHeight: 700, clientHeight: 0, scrollTop: 0, parts: {},
      style: { setProperty: (k, v) => vars.set(k, String(v)), getPropertyValue: k => vars.get(k) ?? '', removeProperty: k => vars.delete(k) },
      get id() { return id; }, set id(v) { id = v; byId.set(v, e); },
      classList: { add: (...c) => c.forEach(x => cls.add(x)), remove: (...c) => c.forEach(x => cls.delete(x)), contains: c => cls.has(c), toggle: (c, want = !cls.has(c)) => { if (want) cls.add(c); else cls.delete(c); return !!want; }, [Symbol.iterator]: () => cls[Symbol.iterator]() },
      setAttribute() {}, getAttribute: () => null, removeAttribute() {}, appendChild: c => { e.children.push(c); return c; }, append() {}, remove() {}, contains: () => false, closest: () => null,
      addEventListener: (k, f) => on.set(k, [...(on.get(k) ?? []), f]), send: (k, ev) => { for (const f of on.get(k) ?? []) f(ev); },
      querySelector: q => e.parts[q] ?? null, querySelectorAll: () => [], getClientRects: () => [1], getBoundingClientRect: () => box(0, 10) };
    return e;
  };
  const at = b => ({ getClientRects: () => [1], getBoundingClientRect: () => b }), key = { focus: () => S.focus.push('key') };
  const close = { click: () => { S.closed++; S.hand = false; doc.activeElement = { focus() {} }; } };
  const doc = { visibilityState: 'visible', activeElement: key, createElement: make, getElementById: k => byId.get(k) ?? null, elementFromPoint: () => null, elementsFromPoint: () => [], addEventListener() {},
    querySelector: q => (q === '.hand:not([hidden]) [data-act="hand-close"]' && S.hand ? close : null),
    querySelectorAll: q => (q === '#hud-tl .search-row > *' ? (row ? [at(box(row - 36, row, 12, 48)), at(box(row - 36, row, 54, 230))] : []) : q === '.hand:not([hidden])' ? (S.hand ? [at(box(handTop, handTop + 207, 12, 532))] : []) : q.startsWith('#rail') ? [at(box(...rail, 12, 300))] : q === '#panel' && S.panel ? [at(box(S.panel, height - 12, 12, 372))] : []) };
  doc.documentElement = make('html'); doc.head = make('head'); doc.body = make('body');
  const side = make('section'); side.id = 'panel'; side.dataset.doc = ''; if (panel) side.dataset.drawer = 'open';
  startGoalHud(doc, { FS: null, read: async () => null });
  const card = byId.get('demo-goal'), away = () => card.classList.contains('dg-off'), part = b => ({ getClientRects: () => card.getClientRects(), getBoundingClientRect: () => (away() ? box(0, 0, 0, 0) : b) });
  card.scrollHeight = tall; card.getClientRects = () => (away() ? [] : [1]);   // (a card that is away has no box, and nothing in it has)
  card.parts.header = part(box(0, head)); if (race) card.parts['.dg-race'] = part(box(head, head + 24));
  return { S, card, frame() { for (const f of frames.splice(0)) f(0); }, show() { card.send('click', { target: { closest: () => ({ dataset: { dg: 'fold' } }) } }); },
    away, high: () => Math.min(tall + 2, card.classList.contains('dg-forced') ? Math.min(360, height * 0.4) : parseFloat(card.style.maxHeight)),
    /** The card's top edge on the screen: from the gap under it, its content and its cap. */
    top() { return height - parseFloat(card.style.getPropertyValue('--dg-corner-bottom')) - this.high(); }, done() { for (const [k, d] of keep) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
}

test('a goal card opened with no room above the left column: the village\'s card gives the corner up, and the card opens inside the screen', async () => {
  assert.equal(openGap({ gap: 718, tall: 700, viewH: 900 }), 452, 'from 88 px down: under the top bar');
  assert.equal(openGap({ gap: 718, tall: 202, viewH: 900 }), 610, 'a short one is no taller than its content');
  assert.equal(openGap({ gap: 300, tall: 700, viewH: 900 }), 300, 'with room above the column: the corner\'s own place');
  assert.equal(openGap({ gap: 600, tall: 700, viewH: 720 }), 344, 'at most 40 % of a low window');
  assert.equal(openGap({ gap: 200, tall: 700, viewH: 120 }), 12);
  const p = await corner();
  try {
    p.frame(); p.frame();
    assert.equal(p.card.classList.contains('dg-short'), true, '102 px are too few: header and race line only');
    // one press, whether the card was folded or not: the village's card goes by its own ×, the pressed key keeps the focus
    p.show();
    assert.deepEqual([p.S.closed, p.S.focus.length > 0], [1, true]);
    p.frame(); p.frame();
    assert.equal(p.card.classList.contains('folded'), false);
    assert.equal(p.card.classList.contains('dg-short'), false, '320 px above "While you wait": the whole card, at its own place');
    assert.equal(p.card.style.maxHeight, '320px');
    // the village's card comes back: it was asked for last, the goal card keeps to its header and race line
    p.S.hand = true; p.frame(); p.frame();
    assert.deepEqual([p.card.classList.contains('dg-short'), p.card.classList.contains('dg-forced')], [true, false]);
  } finally { p.done(); }
  // what lies in the card's own layer (an open sheet) it may cover: from under the top bar down, never past the screen's edge
  const q = await corner({ hand: false, panel: 200 });
  try {
    q.frame(); q.frame(); q.show(); q.frame(); q.frame();
    assert.deepEqual([q.S.closed, q.card.classList.contains('dg-forced'), q.top()], [0, true, 88]);
    // ... until the village's card comes up
    q.S.hand = true; q.frame(); q.frame();
    assert.equal(q.card.classList.contains('dg-forced'), false);
  } finally { q.done(); }
});

/**
 * The walletless War on 13 windows, measured in the built page by the checker of 2026-12-26 (the same numbers in Japanese and English; the village's card up,
 * the goal card folded, 298 px tall): `floor` the top of what stands under the goal card, `place` where that card began when it had room enough.
 */
const WINDOWS = [['768x1024', 361], ['820x1180', 508, 202], ['1024x768', 247], ['1280x720', 406], ['1280x800', 265], ['1366x768', 247], ['1440x789', 259], ['1440x900', 289], ['1536x864', 268], ['1680x1050', 377], ['1920x970', 330], ['1920x1080', 408], ['2560x1440', 768, 462]];
test('the goal card stands under "Search the map" and "Start over", not on them: 13 windows', async () => {
  for (const [size, floor, place = 108] of WINDOWS) {
    const [width, height] = size.split('x').map(Number), p = await corner({ width, height, row: 100, handTop: floor, rail: [height - 60, height - 12], tall: 296, head: 40, race: false });
    try {
      p.frame(); p.frame();
      assert.deepEqual([p.away(), p.top()], [false, place], `${size}: the row's foot is y 100`);
      assert.ok(p.top() + p.high() <= floor - 8, `${size}: and it ends above what stands below`);
    } finally { p.done(); }
  }
  // an open card without the village's card (1440x789: 434 px above "While you wait"), and one opened over the column
  const p = await corner({ height: 789, hand: false, row: 100, rail: [434, 700] });
  try { p.frame(); p.frame(); assert.deepEqual([p.card.classList.contains('dg-short'), p.top()], [false, 108]); } finally { p.done(); }
  const q = await corner({ hand: false, panel: 200, row: 100 });
  try { q.frame(); q.frame(); q.show(); q.frame(); q.frame(); assert.deepEqual([q.card.classList.contains('dg-forced'), q.top()], [true, 108]); } finally { q.done(); }
});

test('no room for even its header under that row: the goal card is away, stays away, and opens at a press', async () => {
  // 1280x800 in Japanese, turn 19: "While you wait" reaches up to y 54, the village's card stands under it — the goal card lay behind the top bar, at y 1
  const p = await corner({ width: 1280, height: 800, row: 100, handTop: 522, rail: [54, 484], tall: 298, head: 40, race: false });
  try {
    p.frame();
    for (let i = 0; i < 5; i++) { p.frame(); assert.equal(p.away(), true, `look ${i}: it has no height to read now, and does not come back for one look`); }
    p.show();
    assert.equal(p.away(), false, 'at the press, not a look later: the button it was opened for takes the focus');
    p.frame(); p.frame();
    assert.deepEqual([p.away(), p.card.classList.contains('dg-forced')], [false, true]);
    assert.ok(p.top() >= 108, `under the row: ${p.top()}`);
    p.show(); p.frame(); p.frame();
    assert.equal(p.away(), true, 'folded again: away as before');
  } finally { p.done(); }
});
