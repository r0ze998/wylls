// THE WAR'S NEXT-STEP BUTTON (owner r0ze 2026-12-13 08:01 JST, inbox 2026-12-13-0801-r0ze-all-approved.md §4.2): one
// bottom-right button names the next pending choice in r0ze's order — pick a nation → urgent (pact offer / T45 exile vote /
// betrayal or threat) → the guide's build/train/muster → an idle village → a ready army's march → a win-path action → a pact
// opportunity (T10+) → an unset guess pin (before T65) → watch until the next turn → the result / play again. A press moves
// the camera and opens or focuses the choice; it NEVER sends an order.
//   - nextSteps (pure) on goal records of a real war world (keyless sample world, a hand-moved clock) and on records with
//     each case written in: the order, the labels (EN + JA), what a press does;
//   - never posts: every step's press is an opener or a focus (OPENERS never meet app.mjs SENDS), the module has no request;
//   - the placement, the 「ほか N」 count, the countdown;
//   - the page: the chunk is fetched only in the war (page-app.mjs), lazily.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import { createGuess, setPin } from '../demo/src/guesspin.mjs';
import * as N from '../demo/src/nextbtn.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const name = n => NAMES[n] ?? String(n);
const TURN = 12;
const CRYPTO = /\b(wallet|token|crypto|blockchain|NFT|Solana|USDC|on-chain|lamports?|SOL)\b|ウォレット|トークン|暗号資産|ブロックチェーン/i;

/** A page-like war world (boot.mjs's options) on a hand-moved clock, the player joined as `nation`. */
async function world({ nation = 2 } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, camps: false, travelers: false,
    war: true, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  const j = live.testPlay.join(nation, null);
  assert.ok(j?.ok, JSON.stringify(j));
  return { live, turns: n => { for (let k = 0; k < n; k++) step(TURN * 1000); } };
}
const page = (x = {}) => ({ joined: true, items: [], paths: [], guess: createGuess('persona'), secsLeft: 7, name, ...x });
const kinds = steps => steps.map(s => (s.sub && s.kind === 'urgent' ? `urgent/${s.sub}` : s.kind));
/** The record with the pact part overridden. */
const withPact = (g, p) => ({ ...g, pact: { ...g.pact, ...p } });

// ------------------------------------------------------------------ the order
test('before the match: "Pick a nation", then "Found your village" once a nation is picked; nothing else', async () => {
  assert.deepEqual(kinds(N.nextSteps(null, page({ joined: false }))), ['pick']);
  const s = N.nextSteps({ posted: null, war: { T: 0 } }, page({ joined: false }));
  assert.deepEqual([s[0].label.en, s[0].label.ja, s[0].open.do, s[0].open.ready], ['Pick a nation', '国を選ぶ', 'join', false]);
  const r = N.nextSteps({ posted: null, war: { T: 0 } }, page({ joined: false, joinReady: true }));
  assert.deepEqual([r[0].label.en, r[0].label.ja, r[0].open.ready], ['Found your village', '村を置く', true]);
  // (joined, the village not on the record yet: only "watch")
  assert.deepEqual(kinds(N.nextSteps({ posted: null, war: { T: 0 } }, page())), ['watch']);
});

test('a real war world at T0: guide → idle village → win-path actions → pin → watch; ORDER holds; the count and the label', async () => {
  const w = await world();
  const g = w.live.goal();
  assert.ok(Number.isInteger(g.posted) && g.war, 'the match started');
  const items = [{ kind: 'build', short: 'Build queue empty', p: 0, q: 0 }, { kind: 'idle', short: 'Hosts ready to march 1', p: 0, q: 0, tile: 3 }, { kind: 'muster', short: 'Troops to form 100', p: 0, q: 0 }, { kind: 'draft', short: 'Unsent order', p: 0, q: 0 }];
  const paths = [{ dg: 'sci', path: 'science', text: 'Contribute 12' }, { dg: 'aid', path: 'diplomacy', text: 'Send 60 food' }];
  const s = N.nextSteps(g, page({ guide: { act: 'ob-go', data: {}, short: 'Open the build list' }, items, paths }));
  assert.deepEqual(kinds(s), ['guide', 'village', 'village', 'march', 'march', 'path', 'path', 'pin', 'watch']);
  assert.deepEqual(s.filter(x => x.kind === 'march').map(x => x.sub), ['draft', 'idle'], 'a march being written first, then the hosts ready');
  assert.equal(s[0].label.en, 'Open the build list');
  assert.deepEqual(s[0].open, { do: 'act', act: 'ob-go', data: {} });
  assert.equal(s.find(x => x.kind === 'path').label.en, 'Science: Contribute 12');
  assert.equal(s.find(x => x.kind === 'path').label.ja, '科学: Contribute 12');
  assert.equal(s.find(x => x.kind === 'pin').label.en, "Guess Aster's ruler (5 left)");
  assert.equal(s.find(x => x.kind === 'pin').label.ja, 'Asterの君主を推理（あと5国）');
  assert.equal(s.at(-1).label.en, 'Next turn in 7 s');
  assert.equal(s.at(-1).label.ja, '次のターンまで7秒');
  const rank = s.map(x => N.ORDER.indexOf(x.kind));
  assert.deepEqual(rank, [...rank].sort((a, b) => a - b), 'never out of r0ze\'s order');
  assert.equal(N.moreOf(s), 7, 'every other step but "watch"');
  // (verify-war-next-button, Q-WNB-3 ★ (a): "watch" takes the camera to the player's own village when the page reads one —
  //  the nation's flag castle, another province, only without it)
  assert.deepEqual(N.nextSteps(g, page({ home: { p: -2, q: 2, tile: 39 } })).at(-1).target.camera, { p: -2, q: 2, tile: 39 }, 'watch: the own village');
  assert.deepEqual(N.nextSteps(g, page()).at(-1).target.camera, N.seatOf(g, g.player), 'watch without a village read: the own castle');
  // (no pact opportunity before T10: alliances open at turn 10)
  assert.equal(s.some(x => x.kind === 'pact'), false);
  const html = N.buttonHtml(s, 'ja');
  assert.match(html, /Open the build list/);
  const text = h => h.replace(/<[^>]+>/g, '');
  // (ui-trim-1217, owner r0ze 2026-12-17: no 「ほか 7」 / "7 more" count badge on the button — the long press lists everything waiting, and the count
  //  stays in the button's name for a screen reader: NEXT_TEXT label)
  assert.doesNotMatch(text(html), /ほか 7|7 more/);
  assert.doesNotMatch(N.buttonHtml(s, 'en') + html, /nb-more|nb-mw/);
  assert.equal(N.moreOf(s), 7);
  assert.equal(N.NEXT_TEXT.ja.label('建設をひらく', 7), '次にやること：建設をひらく（ほか 7）');
});

test('a guide step whose own press would send is shown as the guide\'s steps card; the to-do items press "attn-go" as the to-do rows do', async () => {
  const w = await world();
  const g = w.live.goal();
  for (const act of ['settle-explore', 'home-scout-train', 'home-scout-muster', 'ob-seen', 'demo-again']) {
    const s = N.nextSteps(g, page({ guide: { act, data: { x: 1 }, short: 'step' } }));
    assert.deepEqual(s[0].open, { do: 'act', act: 'guide-open', data: {} }, act);
  }
  const s = N.nextSteps(g, page({ items: [{ kind: 'idle', short: 'Hosts ready to march 1', p: 4, q: -2, tile: 9 }] }));
  assert.deepEqual(s[0].open, { do: 'attn', kind: 'idle', p: 4, q: -2, i: 0 });
  assert.deepEqual(s[0].target.camera, { p: 4, q: -2, tile: 9 });
});

test('urgent, in r0ze\'s order: a pact offer (and "Extend?") → the exile vote → a betrayal → a threat; above the guide', async () => {
  const w = await world();
  w.turns(12);
  const g0 = w.live.goal(), me = g0.player, b = g0.turn, posted = g0.posted;
  const rec = g0.pact;
  const g = withPact(g0, {
    offers: [{ id: 41, from: 0, to: me, kind: 'ally', bell: b, expires: b + 3 }, { id: 42, from: me, to: 3, kind: 'truce', bell: b, expires: b + 3 }],
    pacts: [{ id: 7, a: me, b: 4, kind: 'ally', from: b - 18, end: b + 2, left: 2, extend: [] }],
    log: [...(rec.log ?? []), { kind: 'betray', bell: b - 1, a: 5, b: me, pact: 9 }],
    exileVote: { at: b + 3, mine: null, result: null },
  });
  const items = [{ kind: 'incoming', short: 'Raid turn 99', p: 0, q: 0 }, { kind: 'build', short: 'Build queue empty', p: 0, q: 0 }];
  const s = N.nextSteps(g, page({ guide: { act: 'ob-go', data: {}, short: 'Open the build list' }, items }));
  assert.deepEqual(kinds(s).slice(0, 6), ['urgent/offer', 'urgent/extend', 'urgent/vote', 'urgent/betrayed', 'urgent/incoming', 'guide']);
  assert.equal(s[0].label.en, 'Aster offers an alliance');
  assert.equal(s[0].label.ja, 'Asterが同盟を申し込んでいます');
  assert.deepEqual(s[0].open, { do: 'focus', sel: '#demo-goal [data-wp="accept"][data-wp-offer="41"]' }, 'Accept is focused, never pressed');
  assert.equal(s[1].label.en, 'Alliance with Ember ends in 2 turns');
  assert.equal(s[1].open.sel, '#demo-goal [data-wp="extend"][data-wp-pact="7"]');
  assert.equal(s[2].label.en, 'Exile vote in 3 turns');
  assert.equal(s[2].label.ja, '追放投票まであと3ターン');
  assert.deepEqual([s[2].open.ensure, s[2].open.sel], ['[data-wp="vote-open"]', '#demo-goal [data-wp="vote"]'], '"Vote" opens the list; the vote is the player\'s press');
  assert.equal(s[3].label.en, 'Fjordal betrayed you');
  assert.deepEqual(s[3].open, { do: 'pact', nation: 5 });
  assert.equal(s.some(x => x.sub === 'offer' && x.nation === me), false, 'the player\'s own offer is no choice');
  // (with an alliance the pact opportunity is gone; the own offer waiting too)
  assert.equal(s.some(x => x.kind === 'pact'), false);
  // the vote: not yet 5+ turns before, not once voted, not after the result
  assert.equal(N.nextSteps(withPact(g, { exileVote: { at: b + N.VOTE_SOON + 1, mine: null, result: null } }), page()).some(x => x.sub === 'vote'), false);
  assert.equal(N.nextSteps(withPact(g, { exileVote: { at: b + 2, mine: 1, result: null } }), page()).some(x => x.sub === 'vote'), false);
  assert.equal(N.nextSteps(withPact(g, { exileVote: { at: b, mine: null, result: { bell: b, exiled: null, counts: {} } } }), page()).some(x => x.sub === 'vote'), false);
  // a betrayal is urgent BETRAYED_TURNS turns
  const old = withPact(g, { log: [{ kind: 'betray', bell: b - N.BETRAYED_TURNS - 1, a: 5, b: me, pact: 9 }] });
  assert.equal(N.nextSteps(old, page()).some(x => x.sub === 'betrayed'), false);
  assert.equal(posted <= b, true);
});

test('a threat: a rival one step from winning (the strip\'s "check") is urgent — the pact card of that nation, the camera on its castle', async () => {
  // a real match played to its end: the records where a rival stood in check
  const w = await world();
  let seen = null;
  for (let k = 0; k < 80 && !seen; k++) {
    w.turns(1);
    const g = w.live.goal();
    if (g.result) break;
    const s = N.nextSteps(g, page());
    const t = s.find(x => x.sub === 'threat');
    if (t) seen = { g, s, t };
  }
  assert.ok(seen, 'a rival came close to winning in this match');
  const { g, s, t } = seen;
  assert.notEqual(t.nation, g.player);
  assert.deepEqual(t.open, { do: 'pact', nation: t.nation });
  assert.deepEqual(t.target.camera, N.seatOf(g, t.nation));
  assert.match(t.label.en, new RegExp(`^${name(t.nation)} is close to winning \\((Castles|Science|Great Work|Marker|Council)\\)$`));
  assert.match(t.label.ja, new RegExp(`^${name(t.nation)}が勝利目前（(旗城|科学|大事業|マーカー|評議会)）$`));
  assert.equal(s[0].kind, 'urgent');
});

test('a pact opportunity from T10: the first nation an alliance can be offered to, past the nations near a win and the traitors; none with an ally or an own offer waiting', async () => {
  const w = await world();
  w.turns(11);
  const g = withPact(w.live.goal(), { offers: [], pacts: [], traitor: {} });
  assert.ok(g.war.T >= 10, `T${g.war.T}`);
  const s = N.nextSteps(g, page());
  const p = s.find(x => x.kind === 'pact');
  assert.ok(p, kinds(s).join());
  assert.notEqual(p.nation, g.player);
  assert.deepEqual(p.open, { do: 'pact', nation: p.nation }, 'the pact card opens (its Ally button focused); the offer is the player\'s press');
  assert.equal(p.label.en, `Ally with ${name(p.nation)}?`);
  assert.equal(p.label.ja, `${name(p.nation)}と同盟する？`);
  const marked = withPact(g, { traitor: { [p.nation]: g.turn + 5 } });
  assert.notEqual(N.nextSteps(marked, page()).find(x => x.kind === 'pact')?.nation, p.nation, 'not a nation with a traitor\'s mark');
  assert.equal(N.nextSteps(withPact(g, { offers: [{ id: 1, from: g.player, to: 0, kind: 'ally', bell: g.turn, expires: g.turn + 3 }] }), page()).some(x => x.kind === 'pact'), false);
});

test('the guess pin: the first unset rival until every rival is pinned, the lock (T65 or a locked state) ends it', async () => {
  const w = await world();
  const g = w.live.goal(), me = g.player;
  let gs = createGuess('persona');
  const rivals = [0, 1, 2, 3, 4, 5].filter(n => n !== me);
  assert.equal(N.nextSteps(g, page({ guess: gs })).find(x => x.kind === 'pin').nation, rivals[0]);
  gs = setPin(gs, rivals[0], 'avenger', g.turn);
  const p = N.nextSteps(g, page({ guess: gs })).find(x => x.kind === 'pin');
  assert.deepEqual([p.nation, p.n, p.open.do], [rivals[1], 4, 'pin']);
  for (const n of rivals) gs = setPin(gs, n, 'mediator', g.turn);
  assert.equal(N.nextSteps(g, page({ guess: gs })).some(x => x.kind === 'pin'), false, 'all pinned');
  assert.equal(N.nextSteps(g, page({ guess: { ...createGuess(), lockedAt: g.turn } })).some(x => x.kind === 'pin'), false, 'locked');
  assert.equal(N.nextSteps({ ...g, war: { ...g.war, T: 65 } }, page()).some(x => x.kind === 'pin'), false, 'T65');
});

test('the result: only "Result · Play again" — it reopens or focuses the result screen, never starts over by itself', async () => {
  const w = await world();
  const g = { ...w.live.goal(), result: { state: 'lost', bell: 200, nations: [0] } };
  const s = N.nextSteps(g, page({ items: [{ kind: 'build', short: 'x', p: 0, q: 0 }] }));
  assert.deepEqual(kinds(s), ['result']);
  assert.deepEqual([s[0].label.en, s[0].label.ja, s[0].open.do], ['Result · Play again', '結果 · もう一度', 'result']);
  assert.equal(N.moreOf(s), 0);
});

// ------------------------------------------------------------------ never posts
test('never posts: a whole match — every step\'s press is an opener or a focus; OPENERS never meet app.mjs SENDS; no request in the module', async () => {
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('the next-step button made a request'); };
  try {
    const w = await world();
    const sends = new Set([...src('../../permutation-server/web/frontier/app.mjs').match(/export const SENDS = Object\.freeze\(new Set\(\[([\s\S]*?)\]\)\)/)[1].matchAll(/'([\w-]+)'/g)].map(m => m[1]));
    assert.ok(sends.has('march-send') && sends.has('build') && sends.has('settle-explore') && sends.size > 30, `${sends.size} sends read`);
    for (const a of N.OPENERS) assert.equal(sends.has(a), false, `${a} is an opener, not a send`);
    for (const a of ['demo-again', 'join', 'vote', 'accept']) assert.equal(N.OPENERS.includes(a), false, a);
    const ordersBefore = w.live.orders.length;
    const seen = new Set();
    for (let k = 0; k < 90; k++) {
      const g = w.live.goal();
      const s = N.nextSteps(g, page({ guide: { act: 'ob-go', data: {}, short: 'Step' }, items: [{ kind: 'idle', short: 'Hosts', p: 0, q: 0 }], paths: [{ dg: 'eco', path: 'economy', text: 'Send' }] }));
      for (const x of s) {
        seen.add(x.kind);
        assert.ok(N.OPEN_DO.includes(x.open.do), `${x.id}: ${x.open.do}`);
        if (x.open.do === 'act') assert.ok(N.OPENERS.includes(x.open.act), x.open.act);
        if (x.open.ensure) assert.ok(N.TOGGLES.includes(x.open.ensure), x.open.ensure);
        for (const l of ['en', 'ja']) assert.ok(typeof x.label[l] === 'string' && x.label[l].length && !CRYPTO.test(x.label[l]), `${x.id} ${l}: ${x.label[l]}`);
      }
      if (g.result) break;
      w.turns(1);
    }
    assert.equal(calls, 0, 'no request');
    assert.equal(w.live.orders.length, ordersBefore, 'reading the steps adds no world order');
    for (const k of ['guide', 'march', 'path', 'pin', 'watch', 'result']) assert.ok(seen.has(k), `${k} seen (${[...seen].join()})`);
  } finally { globalThis.fetch = realFetch; }
  const code = src('../demo/src/nextbtn.mjs');
  // (demo-polish, final-live-pass I-3) a phone: the label wraps to two lines in a narrower button — never cut (ui-trim-1217, owner r0ze 2026-12-17: no "+N")
  assert.match(code, /@media \(max-width:700px\)\{#war-next:not\(\.nb-compact\)\{max-width:min\(184px,calc\(100vw - 16px\)\)\}\}/);
  // (lane6: two lines at every width; a wide screen's one line of 300 px cut the longest labels)
  assert.match(code, /\n#war-next:not\(\.nb-compact\) \.nb-t\{white-space:normal;text-wrap:balance;word-break:auto-phrase;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow-wrap:anywhere\}\n/);
  assert.doesNotMatch(code, /nb-more/);
  // (ui-trim-1217, owner r0ze 2026-12-17: the top strip's guide chip stands down while this button shows the same guide step with its words)
  assert.ok(code.includes('body:has(#war-next[data-nb-kind="guide"]:not([hidden]):not(.nb-compact)) #attn-pill[data-next="guide"]{display:none}'));
  assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|\/gw\/|sendBeacon/, 'the module has no request of its own');
  // (the only page controls it PRESSES: the openers through a data-act button, and the TOGGLES)
  assert.deepEqual([...code.matchAll(/q\('([^']+)'\)\?\.click\(\)/g)].map(m => m[1]), ['#demo-goal [data-dg="fold"]', '#war-pact-card [data-wp="close"]', '#demo-rel-panel:not([hidden]) [data-rel-act="close"]', '#demo-goal [data-dg="fold"]', '#demo-goal [data-dg="result"]'], 'closing the pact card or the relations card, or folding a goal card that was opened over the left column, sends nothing (lane6: they lay over what the next step opened)');
  for (const x of ['#war-pact-card [data-wp="close"]', '#demo-rel-panel:not([hidden]) [data-rel-act="close"]', '#demo-goal [data-dg="fold"]', '#demo-goal [data-dg="result"]']) assert.ok(N.TOGGLES.includes(x), x);
  // (lane6: app.mjs village-build WITH an item builds at once: the button never gives it one)
  assert.doesNotMatch(code, /village-build[^\n]*data: \{[^}]*item/);
  assert.match(code, /if \(o\.ensure && !q\(`#demo-goal \$\{o\.when\}`\)\) q\(`#demo-goal \$\{o\.ensure\}`\)\?\.click\(\);/);
  assert.match(code, /function act\(name, data = \{\}\) \{\n    if \(!OPENERS\.includes\(name\)\) return false;/);
});

// ------------------------------------------------------------------ the button: count, countdown, place, words
test('the countdown, the count, the place (desktop above the zoom column; phone above the sheet or the tab bar)', () => {
  assert.equal(N.secsToTurn({ into: 0, turnSecs: 12 }), 12);
  assert.equal(N.secsToTurn({ into: 300, turnSecs: 12 }), 6);
  assert.equal(N.secsToTurn({ into: 599, turnSecs: 12 }), 1);
  assert.equal(N.secsToTurn({ into: 10, turnSecs: 12, paused: true }), null);
  assert.equal(N.secsToTurn(null), null);
  assert.equal(N.moreOf([{ kind: 'watch' }]), 0);
  assert.equal(N.moreOf([{ kind: 'pin' }, { kind: 'watch' }]), 0);
  assert.equal(N.moreOf([{ kind: 'guide' }, { kind: 'pin' }, { kind: 'watch' }]), 1);
  // desktop 1440×900: the zoom column at x 1208–1244, y 764 →
  assert.deepEqual(N.placeOf({ tools: { left: 1114, right: 1244, top: 764, width: 130, height: 124 }, hand: { top: 772, width: 740, height: 116 }, tabs: null }, 1440, 900), { right: 196, bottom: 144, hidden: false });
  // phone 390×844: no zoom column; the sheet from y 608, the tab bar from 785
  assert.deepEqual(N.placeOf({ tools: null, hand: { top: 608, width: 390, height: 178 }, tabs: { top: 785, width: 390, height: 59 } }, 390, 844), { right: 8, bottom: 244, hidden: false });
  assert.deepEqual(N.placeOf({ tools: null, hand: null, tabs: { top: 785, width: 390, height: 59 } }, 390, 844), { right: 8, bottom: 67, hidden: false });
  // a phone's map tools stand at the top right (the World button): not the anchor
  const R = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
  assert.deepEqual(N.placeOf({ tools: R(300, 60, 382, 104), hand: R(0, 608, 390, 786), tabs: R(0, 785, 390, 844) }, 390, 844), { right: 8, bottom: 244, hidden: false });
  // sideways phone 667×375: above the sheet, clear of the goal card (x ≤ 409)
  assert.deepEqual(N.placeOf({ tools: R(577, 60, 659, 104), hand: R(0, 210, 667, 317), tabs: R(0, 316, 667, 375) }, 667, 375, { avoid: [R(58, 98, 409, 293)], top: 56 }), { right: 8, bottom: 173, hidden: false });
  // it steps up above what it would cover (the war strip here) …
  assert.deepEqual(N.placeOf({ tools: null, hand: R(0, 608, 390, 786), tabs: null }, 390, 844, { avoid: [R(150, 500, 390, 600)], top: 56 }), { right: 8, bottom: 352, hidden: false });
  // a sideways phone with its sheet up (from y 170) and the war strip to x 478: no room for the words, room for the compact
  //  button (its mark and its count; the words stay in its name)
  const side = [{ tools: R(577, 60, 659, 104), hand: R(0, 170, 667, 317), tabs: R(0, 316, 667, 375) }, 667, 375];
  assert.equal(N.placeOf(...side, { avoid: [R(58, 98, 478, 168)], size: { w: 220, h: 44 }, top: 56 }).hidden, true);
  assert.deepEqual(N.placeOf(...side, { avoid: [R(58, 98, 478, 168)], size: { w: N.COMPACT_W, h: 44 }, top: 56 }), { right: 8, bottom: 213, hidden: false });
  // … and with no room left under the top bar it is hidden (a raised sheet over most of the screen)
  assert.equal(N.placeOf({ tools: null, hand: R(0, 80, 390, 786), tabs: R(0, 785, 390, 844) }, 390, 844, { top: 56 }).hidden, true);
  const all = N.listHtml([{ id: 'offer:1', kind: 'urgent', label: { en: 'A <b>', ja: 'あ' } }, { id: 'watch', kind: 'watch', label: { en: 'W', ja: 'ワ' } }], 'en');
  assert.match(all, /role="menuitem" class="nb-row nb-urgent" data-nb-i="0" data-nb-id="offer:1" aria-current="true">A &lt;b&gt;</);
  assert.match(all, /data-nb-i="1" data-nb-id="watch">W</);
  assert.match(N.NEXT_TEXT.ja.label('村を置く', 2), /^次にやること：村を置く（ほか 2）$/);
  assert.match(N.NEXT_TEXT.en.label('Found your village', 0), /^Next step: Found your village$/);
});

test('page: the chunk is fetched only in the war, lazily (a dynamic import after the page\'s first load); handed the to-do items', () => {
  const pa = src('../demo/src/page-app.mjs');
  const line = pa.split('\n').find(l => l.includes("import('./nextbtn.mjs')"));
  assert.ok(line, 'page-app.mjs starts the button');
  // (solo-war-p6 #720: the war is the page's default — WAR_PAGE = __wyllsDemo.war, warmode.mjs; ?classic=1 has no war chunk)
  assert.match(line, /^if \(globalThis\.document && WAR_PAGE\) import\('\.\/nextbtn\.mjs'\)/);
  assert.match(pa, /^const WAR_PAGE = globalThis\.__wyllsDemo\?\.war === true;$/m);
  assert.match(line, /m\.startNextButton\(document, \{ lang: pageLang, factionName, FS: fstate\.FS, items: warNextItems, guideTarget: warGuideTarget, motion: warMotion, hosts: warHosts, guard: castleGuard, arrive: warArrivals\(fstate\.FS\) \}\)/);
  assert.match(pa, /^import \{ guideTarget as warGuideTarget \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/hud\/guide\.mjs';$/m);
  assert.match(pa, /^import \{ attentionItems as warNextItems \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/hud\/hud\.mjs';$/m);
  // (r0ze 2026-12-29: what the steps of an announced science need — the hosts, who stands in the own castle, when a host would arrive —, and the press that sets the place)
  assert.match(pa, /^import \{ ownHosts as warHosts \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/hud\/subject\.mjs';$/m);
  assert.match(pa, /^import \{ arrivalsOf as warArrivals \} from '\.\/marchtime\.mjs';$/m);
  assert.match(src('../demo/src/nextbtn.mjs'), /return \{ advice: adviceNow, hosts, atCastle, there, coming, arrive: deps\.arrive \?\? null, guideKind,/);
  // (2026-12-30: … and from the turn on which the next tech announces, whose guard is not idle: the goal card's own answer, FS.demoGuard)
  assert.match(src('../demo/src/nextbtn.mjs'), /const post = c \?\? fs\?\.demoGuard \?\? null;/); assert.match(src('../demo/src/nextbtn.mjs'), /hosts = \(said\.length \|\| post\) && fs && deps\.hosts \? deps\.hosts\(fs\) : \[\];/);
  assert.match(src('../demo/src/nextbtn.mjs'), /const atCastle = post \? hosts\.filter\(h => h\.p === post\.p && h\.q === post\.q && h\.tile === post\.tile\)\.map\(h => String\(h\.id\)\) : \[\];/);
  assert.match(src('../demo/src/nextbtn.mjs'), /const coming = !!c && \(fs\?\.marches \?\? \[\]\)\.some\(m => m\.dest\?\.p === c\.p && m\.dest\.q === c\.q && m\.dest\.tile === c\.tile\);/);
  assert.match(src('../demo/src/nextbtn.mjs'), /try \{ there = c && fs && deps\.guard \? deps\.guard\(fs, g\) : null; \} catch \{ there = null; \}/);
  assert.match(src('../demo/src/nextbtn.mjs'), /act\(o\.act, o\.data\);\n[^\n]*\n\s*if \(o\.dest\) \{ if \(String\(FS\(\)\?\.compose\?\.host\?\.id\) === o\.data\.host\) act\('dest-quick', o\.dest\); \}/);
  assert.doesNotMatch(pa, /^import .*nextbtn/m, 'never a static import');
  assert.doesNotMatch(src('../demo/src/nextbtn.mjs'), /^import .*frontier\/hud\/hud\.mjs/m, 'the to-do items are handed in (an import from the chunk would split the first load anew)');
});
