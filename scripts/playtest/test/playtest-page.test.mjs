// What a match on the page leaves behind (lib/pagenotes.mjs): which button a person presses for a suggestion, why a
// followed suggestion led nowhere, and the counts of a match; and two readings of the page itself (whole-match-eyes.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { playerEyes } from '../../../permutation-gateway/demo/whole-match-eyes.mjs';
import { atRest, castleOf, fits, pageNotes, pickOf, promptName, REPEAT_FROM, samePrompt, stuckWhy, wantsOf } from '../lib/pagenotes.mjs';
import { onThePage } from '../lib/report.mjs';

const first = (label, x = {}) => wantsOf({ kind: 'guide', label, ...x }).acts[0];
test('one suggestion is one name, whatever number it carries', () => {
  assert.equal(promptName({ kind: 'urgent', label: 'Alliance with Ember ends in 3 turns' }), promptName({ kind: 'urgent', label: 'Alliance with Ember ends in 12 turns' }));
  assert.equal(promptName(null), null);
  assert.equal(samePrompt({ id: 'a', kind: 'x', label: 'Train 200' }, { id: 'a', kind: 'x', label: 'Train 100' }), true);
  assert.equal(samePrompt({ id: 'a', kind: 'x', label: 'Train' }, { id: 'b', kind: 'x', label: 'Train' }), false); assert.equal(samePrompt(null, null), false);
});
test('the button that finishes a suggestion comes first', () => {
  assert.equal(first('Train 200 spearmen'), 'train'); assert.equal(first('Form a host'), 'muster'); assert.equal(first('Prepare troops in my village'), 'muster'); assert.equal(first('Build something'), 'plot-here');
  assert.equal(first('Choose land to march to'), 'march-send'); assert.equal(first('Check your host\'s readiness'), 'march-send');
  assert.equal(first('Ally with Aster?', { kind: 'pact' }), 'wp:share'); assert.equal(first('Aster offers an alliance', { kind: 'urgent', sub: 'offer' }), 'wp:accept'); assert.equal(first('…', { kind: 'urgent', sub: 'extend' }), 'wp:extend'); assert.equal(first('…', { kind: 'urgent', sub: 'vote' }), 'wp:vote');
  assert.equal(first('Build a Library', { kind: 'path' }), 'plot-here'); assert.equal(first('Give science', { kind: 'path' }), 'dg:sci'); assert.equal(first('Guess Aster\'s ruler (5 left)', { kind: 'pin' }), 'gp-pick');
  for (const on of ['wp:ally', 'dg:eco', 'march-send', 'plot-here']) assert.match(on, wantsOf({ kind: 'guide', label: '' }).focus);
  assert.doesNotMatch('wp:betray', wantsOf({ kind: 'guide', label: '' }).focus, 'a betrayal is never pressed because the page put the focus there');
});
test('an order begun and not sent is gone on with, its details are not', () => {
  const draft = wantsOf({ kind: 'march', sub: 'draft', label: 'Order not sent' }).acts;
  assert.equal(draft[0], 'march-send'); assert.ok(draft.includes('sel-open'));
  assert.deepEqual(['Continue the order', '命令の続き', 'Details'].map(text => fits({ act: 'sel-open', text })), [true, true, false]);
  assert.equal(fits({ act: 'build', text: 'Build: Farm (best tile)' }), true);
});
test('a guess at a ruler is pressed as the page lists it, never "no guess", and it sends no order', t => {
  const pin = wantsOf({ kind: 'pin', label: 'Guess Aster\'s ruler (5 left)' });
  assert.equal(pin.note, true, 'what the page keeps for itself is no order'); assert.notEqual(wantsOf({ kind: 'path', label: 'Give science' }).note, true);
  assert.deepEqual(['No guess', '推理なし', 'The Oathkeeper', '誓約者'].map(text => fits({ act: 'gp-pick', text })), [false, false, true, true]);
  const css = Object.getOwnPropertyDescriptor(globalThis, 'getComputedStyle');
  t.after(() => { if (css) Object.defineProperty(globalThis, 'getComputedStyle', css); else delete globalThis.getComputedStyle; });
  globalThis.getComputedStyle = () => ({ display: 'none' });
  const option = { dataset: { gpPick: 'oathkeeper', gpNation: '0' }, id: '', className: '', tagName: 'BUTTON', isConnected: false, textContent: 'The Oathkeeper', parentElement: null, getAttribute: () => null };
  assert.deepEqual(eyes(t, { toasts: [option] }).controls(['gp-pick']).map(c => [c.act, c.text]), [['gp-pick', 'The Oathkeeper']]);
});
test('an army is sent to the nearest castle on the screen where none of the player\'s own stands already', () => {
  const held = { nation: 0, far: 0, on: true }, away = { nation: 3, far: 4, on: false }, near = { nation: 5, far: 9, on: true }, next = { nation: 1, far: 12, on: true };
  assert.equal(castleOf([held, away, near, next]), near, 'the castle the army stands on is no place to march to, and one outside the picture cannot be pressed');
  assert.equal(castleOf([held, away]), null, 'with no other castle in the picture the card\'s own way to a far place is next');
  assert.equal(castleOf([]), null);
});
test('a castle is pressed when the map has come to rest, not while it flies past', () => {
  const c = { nation: 5, x: 700, y: 210 };
  assert.equal(atRest(c, { ...c, x: 700.4 }), true);
  assert.equal(atRest(c, { ...c, x: 640 }), false, 'the map still moves');
  assert.equal(atRest(c, { ...c, nation: 1 }), false, 'another castle has come nearer');
  assert.deepEqual([atRest(null, c), atRest(c, null), atRest(null, null)], [false, false, false], 'one look alone says nothing');
});
test('an order the game refused is written down with what the page said, and is no followed suggestion', () => {
  const lib = [{ id: 'path:science', kind: 'path', label: 'Science: Build a Library (best tile)' }], no = { prompt: 'Science: Build a Library (best tile)', orders: ['Build:Insufficient'], said: ['Not enough wood'] };
  const n = pageNotes([1, 2, 3, 4, 5, 6].map(T => ({ T, prompts: lib, presses: [{ on: 'next-step', gave: 'text' }, { on: 'village-build', gave: 'sent' }, ...(T === 3 ? [{ on: 'drawer-close', gave: 'text', away: true }] : [])], sent: 1, ...(T < 6 ? { refused: [no], stuck: { prompt: no.prompt, why: 'refused' } } : {}) })));
  assert.deepEqual(n.refused, [{ prompt: no.prompt, orders: no.orders, said: no.said, T: 1, n: 5 }]);
  assert.deepEqual([n.stuckTurns, n.stuckWhy, n.putAway, n.stuckButSent], [5, { refused: 5 }, 1, 0], 'a refused order is no order');
  assert.equal(pageNotes([{ T: 1, prompts: lib, sent: 1, stuck: { prompt: 'x', why: 'grey' } }, { T: 2, prompts: lib, sent: 0, stuck: { prompt: 'x', why: 'grey' } }]).stuckButSent, 1);
  assert.deepEqual(n.repeats, [{ prompt: 'path: Science: Build a Library (best tile)', from: 1, n: 6, followed: 1 }], 'pressed six times, done once');
});
test('of several shares the standard one is taken', () => {
  assert.equal(pickOf([{ text: '20%' }, { text: '35%' }, { text: '50%' }]).text, '35%'); assert.equal(pickOf([{ text: 'A' }, { text: 'B' }]).text, 'A'); assert.equal(pickOf([]), null);
});
test('why a suggestion led nowhere: what is there but unseen comes before the map, the map before greyed buttons', () => {
  assert.deepEqual([stuckWhy({ hidden: 1, map: 1, grey: 1 }), stuckWhy({ map: 1, grey: 1 }), stuckWhy({ grey: 2 }), stuckWhy({})], ['hidden', 'map', 'grey', 'nothing']);
});
test('the counts of a match: dead presses, hidden choices, stuck turns by reason, a suggestion that stays', () => {
  const p = (id, label, kind = 'guide') => [{ id, label, kind }], ally = p('pact:4', 'Ally with Ember?', 'pact');
  const turns = [
    { T: 0, prompts: p('b', 'Build something'), presses: [{ on: 'next-step', gave: 'sheet' }, { on: 'build', gave: 'sent' }], sent: 1 },
    { T: 1, prompts: p('w', '', 'watch'), presses: [{ on: 'x', text: 'Go 3', gave: '' }], sweep: [{ on: 'x', text: 'Go 4', gave: '' }] },
    ...[2, 3, 4, 5, 6].map(T => ({ T, prompts: ally, presses: [], sent: T === 2 ? 1 : 0, stuck: T > 3 ? { prompt: 'pact: Ally with Ember?', why: 'grey' } : undefined, hidden: T === 6 ? [{ kind: 'pact', prompt: 'Ally with Ember?', by: 'folded', choices: 3 }] : [] })),
    { T: 7, prompts: ally, covered: { by: 'sheet', label: 'Ally' }, stuck: { prompt: 'x', why: 'map' } },
    { T: 9, prompts: ally },
  ], n = pageNotes(turns);
  assert.deepEqual([n.turns, n.presses, n.sent, n.deadPresses], [9, 4, 2, 2]);
  assert.deepEqual(n.dead, [{ on: 'x', text: 'Go 3', T: 1, n: 2 }], 'a running number does not make another button');
  assert.deepEqual([n.stuckTurns, n.stuckWhy, n.hiddenTurns, n.coveredTurns, n.watchOnly], [4, { grey: 3, map: 1 }, 1, 1, 1]);
  assert.deepEqual(n.stuck[0], { prompt: 'pact: Ally with Ember?', why: 'grey', T: 4, n: 3 });
  assert.deepEqual(n.repeats, [{ prompt: 'pact: Ally with Ember?', from: 2, n: 6, followed: 1 }], 'a missing turn ends a run'); assert.equal(REPEAT_FROM, 5);
  assert.deepEqual(pageNotes([]).repeats, []);
});

/** The player's eyes (whole-match-eyes.mjs) on a stand-in page that answers only what the tested reading asks. */
function eyes(t, { toasts = [], requests = [], summary = () => ({}), modules = {} }) {
  const was = ['document', '__wyllsDemo', '__wm'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  t.after(() => { for (const [k, d] of was) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } });
  globalThis.document = { querySelectorAll: () => toasts, createRange: () => { let of = null; return { selectNodeContents: e => { of = e; }, getClientRects: () => of.words }; } };
  globalThis.__wyllsDemo = { log: { requests }, world: async () => ({ summary }), modules };
  playerEyes();
  return globalThis.__wm;
}
test('a notice is read whether or not its text has a box of its own, and not when it is hidden', t => {
  const toast = (box, words, innerText) => ({ getClientRects: () => (box ? [{}] : []), words: words ? [{}] : [], innerText });
  const wm = eyes(t, { toasts: [toast(true, true, 'Sent to Ember'), toast(false, true, 'That did not work.\n The build queue is full.'), toast(false, false, 'an old one'), toast(true, true, ' ')] });
  assert.deepEqual(wm.notices(), ['Sent to Ember', 'That did not work. The build queue is full.'], 'the phone draws a refusal\'s text without a box (display: contents)');
});
test('the page knows the turn once its own clock has read it, whatever else it asked for', async t => {
  const s = { turn: 41, into: 180, turnSecs: 12 }, FS = { clock: { genesisTs: 1000 }, chain: { seen: () => null } }, wm = eyes(t, { summary: () => s, modules: { 'fstate.mjs': { FS } }, requests: [{ method: 'GET', path: '/h/season' }] });
  assert.deepEqual(await wm.clock(), { turn: 41, left: 0.7, knows: false }, 'no reading yet: a request alone moves no clock');
  FS.chain.seen = () => 1000 + 41 * 600 - 1; assert.equal((await wm.clock()).knows, false, 'read a second before the turn began');
  FS.chain.seen = () => 1000 + 41 * 600 + 5; assert.equal((await wm.clock()).knows, true);
});
test('turns on a late clock and turns that went by are counted, and the table names why armies were turned back', () => {
  const n = pageNotes([{ T: 1 }, { T: 2, clock: 2900 }, { T: 3, clock: 5400, late: true }, { T: 6 }]);
  assert.deepEqual([n.lateClock, n.missed, pageNotes([]).missed], [1, 2, 0]);
  const rec = (seat, armies) => ({ kind: 'browser', style: 'guided', device: 'phone', seat, seed: 1, result: 'lost', page: { ...n, armies } });
  const row = onThePage([rec(0, { arrived: 3, opened: 1, refused: 2, why: { ArrivalBell: 1, Shielded: 1 }, unopened: 0 }), rec(1, { arrived: 1, opened: 0, refused: 1, why: { ArrivalBell: 1 }, unopened: 0 })]).join('\n');
  assert.match(row, /turned back by the world/); assert.match(row, /3 \(ArrivalBell 2, Shielded 1\) \| 2 \| 4 \|/);
  const old = { ...n }; delete old.lateClock; assert.doesNotMatch(onThePage([{ ...rec(0), page: { ...old, armies: { arrived: 1, unopened: 0 } } }]).join('\n'), /turned back/, 'an older set keeps its table');
});
