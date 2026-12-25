// p3-calendar-phone-readability (2026-12-25): the calendar of the player's own timers (hud/calendar.mjs) is readable on a
// phone (390 px) and on a desktop. The layout is measured in a browser by screens/calendar-readable.screen.mjs (not run in
// CI); this file holds what it rests on: the order of the rows, the markup, and the words in both languages. Keyless.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as cal from '../../permutation-server/web/frontier/hud/calendar.mjs';
import { BELL_SECS } from '../../permutation-server/web/frontier/clock.mjs';
import { setTermsPace } from '../../permutation-server/web/frontier/seasonterms.mjs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const app = web('frontier/app.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const card = app.slice(app.indexOf('function notifyMarkup(FS)'), app.indexOf("document?.addEventListener?.('visibilitychange', front)"));
const part = card.slice(card.indexOf('<h4>'));

const G = 1_800_000_000, BELL = 100, NOW = 1_790_000_000_000;
/** Every kind of coming time at once; the chain's clock goes on by a millisecond at each reading, as a real one does. */
function world() {
  let t = G + BELL * BELL_SECS + 30;
  const keep = (p, q, holder, contender) => [`${p},${q}`, { province: { p, q, layoutVersion: 2, resolvedNext: BELL + 1, entries: [], keep: { tile: 30, holder, troops: 9, flags: 0, consolidatedUntilBell: 0, contender, progress: 0, required: 6 } } }];
  return {
    clock: { genesisTs: G, window: () => 600, margin: 60 }, chain: { now: () => (t += .001), rate: 1 }, nowBell: BELL, citizen: { faction: 0 }, holdings: [],
    provinces: new Map([keep(1, 2, 3, 0), keep(4, 5, 0, 3), keep(6, 7, 0, 2)]), ownLand: { player: { tiles: 3, unpaid: true, unpaidSince: BELL } },
    marches: ['a', 'b', 'c'].map(host => ({ entry: { host, arriveBell: BELL + 3 }, dest: { p: 2, q: 0 }, facts: { pipeline: 'sealed' } })),
  };
}

test('events of one turn stand at one time and keep their order, however the clock goes on while the list is made', () => {
  setTermsPace(() => 1);
  const evs = cal.calendarEvents(world(), { nowMs: NOW }), of = k => evs.filter(e => e.kind === k);
  assert.deepEqual(new Set(evs.map(e => e.kind)), new Set(['marchArrival', 'reportDue', 'keepHold', 'keepFall', 'upkeep']));
  assert.deepEqual(of('marchArrival').map(e => e.uid.slice(13, 14)), ['a', 'b', 'c']);
  assert.equal(new Set(of('marchArrival').map(e => e.startMs)).size, 1);
  const keeps = evs.filter(e => e.kind.startsWith('keep'));
  assert.deepEqual(keeps.map(e => e.kind), ['keepHold', 'keepFall', 'keepFall']);
  assert.equal(new Set(keeps.map(e => e.startMs)).size, 1);
});

test('the rows wrap (nothing cuts them), and the key that saves the file is 44 px on a phone', () => {
  assert.match(part, /<ul class="notify-ics">[^\n]*<li>\$\{when\(e\)\} · \$\{e\.title\[lang\(\)\] \?\? e\.title\.ja\}<\/li>/);
  assert.match(part, /<button type="button" class="btn" data-act="ics-download"/);
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(css, /(^|\})\s*\.btn \{[^}]*min-height: var\(--target\)/);
  for (const [, s, d] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.notify-/.test(s)) assert.doesNotMatch(d, /text-overflow|line-clamp|nowrap|overflow: hidden/, s);
});

test('the words, on the page and in the file: both languages, English without Japanese, never a wallet, a connection or signing up', () => {
  setTermsPace(() => 1);
  const word = /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, evs = cal.calendarEvents(world(), { nowMs: NOW });
  for (const e of evs) for (const w of [e.title, e.desc]) {
    assert.doesNotMatch(w.en, /[\u3040-\u30ff\u4e00-\u9fff]/);
    assert.match(w.ja, /[\u3040-\u30ff]/);
    assert.doesNotMatch(`${w.ja} ${w.en}`, word);
  }
  assert.doesNotMatch(cal.icsText(evs, { nowMs: NOW }).replace(/\r\n /g, ''), word);
  assert.doesNotMatch(part, word);
});
