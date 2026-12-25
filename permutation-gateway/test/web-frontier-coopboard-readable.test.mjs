// p3-coopboard-phone-readability (2026-12-25): what hud/coopboard.mjs says in the village card is readable on a phone
// (390 px) and in the desktop's corner sheet: a count is not parted from the words it counts. The layout is measured in a
// browser by screens/coopboard-readable.screen.mjs (not run in CI); this file holds the text and the rules it rests on.
// Keyless: FIXTURE answers only, no network, no key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { villageRequests } from '../../permutation-server/web/frontier/hud/coopboard.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const css = web('frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const PROGRAM = 'Frnt1111111111111111111111111111111111111111';
const FS = { season: { seasonId: 7n }, pin: { programId: PROGRAM }, holdings: [{ p: 2, q: -1, site: 3, gen: 4 }], activeHolding: 0 };
const board = { read: 'ok', config: { season: { programId: PROGRAM, seasonId: '7' } } };
const ask = (i, status) => ({ id: `r${i}`, ctx: { programId: PROGRAM, seasonId: '7' }, to: { p: 2, q: -1, site: 3, gen: 4 }, stateNow: 'open', fulfilment: { status }, sendings: [{ outcome: { status: 'landed' } }] });
const lines = lang => { setLang(lang); try { return villageRequests(FS, board, { read: 'ok', requests: Array.from({ length: 12 }, (_, i) => ask(i, i ? 'undetermined' : 'fulfilled')) }).lines; } finally { setLang('ja'); } };

for (const lang of ['ja', 'en']) test(`${lang}: no line of counts can break between the words and their count`, () => {
  const [, reached, sends] = lines(lang);
  for (const l of [reached, sends]) { assert.doesNotMatch(l, / \d/); assert.match(l, /\u00a0\d/); }
  // (the words themselves are as they were, and a line can still break between two counts)
  assert.equal(reached.replaceAll('\u00a0', ' '), lang === 'ja' ? '依頼量に届いた（下限で証明）1・判定できない 11・届かなかった 0・まだ隊商がない 0' : 'Reached the amount asked (proven by the lower bound) 1 · cannot be judged 11 · not reached 0 · no caravan yet 0');
  assert.match(sends.replaceAll('\u00a0', ' '), lang === 'ja' ? /^送信 12：記録された 12・断られた 0・/ : /^Sends 12: recorded 12 · refused 0 · /);
  if (lang === 'en') assert.match(reached, /1 · cannot be judged\u00a011 · /);
});

test('the slot stands in the card whose Japanese words are not broken over two lines', () => {
  assert.match(web('screens/s1.mjs'), /<section class="vcard vcard-folds s1-card" id="hp-trade"[\s\S]*?\$\{renderCoopSlot\(FS\)\}<\/section>/);
  const l = web('people/leaders.css').split('\n').filter(x => x.startsWith(':lang(ja) :is(.village-head'));
  assert.equal(l.length, 1); assert.match(l[0], /\.vcard-folds\b/); assert.match(l[0], /word-break: auto-phrase/);
});

test('the button and the links are .btn: 44 px high on a phone; a reason is a block of its own', () => {
  const src = web('hud/coopentry.mjs');
  assert.match(src, /<button type="button" class="btn" data-act="coop-open"/); assert.match(src, /<a class="btn small" href=/); assert.match(src, /<p class="blocked">/);
  assert.match(css, /--target: 44px/);
  assert.match(css, /\n\.btn \{ display: inline-flex;[^}]*min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(css, /\n\.btn\.small \{ min-height: var\(--target\)/);
});
