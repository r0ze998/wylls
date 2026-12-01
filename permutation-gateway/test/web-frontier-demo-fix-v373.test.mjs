// fix-v373: Q-V373-1 (a) (owner r0ze 2026-11-30 17:17 "all recommended"; question: inbox 2026-11-30-1145-verify-pr373-questions.md).
// Once the walletless demo's game has a result, the goal warnings told BEFORE the end ("Warning: Dunmar holds 3 of 3 flag
// castles and wins in 18 turns unless you take one back.") close in the notice stack and stay greyed in the list. Display
// only: no rule change; success notices (a castle taken / taken back) and every other notice are untouched.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { liveToasts, renderCentre } from '../../permutation-server/web/frontier/hud/feed.mjs';
import { alertNotice, alertsNotice, endWarnings, TEXT } from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');

const CASTLE = { nation: 1, p: 0, q: 1, tile: 30, holder: 3, since: 120 };
const full = alertNotice({ key: 'full:3:137', kind: 'full', nation: 3, need: 3, k: 3, left: 18, bell: 137 });
const lostOwn = alertNotice({ key: 'lostOwn:0:150', kind: 'lostOwn', castle: { ...CASTLE, nation: 0 }, holder: 3, bell: 150 });
const two = alertsNotice([{ key: 'near:2:140', kind: 'near', nation: 2, need: 3, k: 2, left: null, bell: 140 }, { key: 'att:1:140', kind: 'attacked', castle: CASTLE, bell: 140, left: 305 }]);
const took = alertNotice({ key: 'cap:1:130', kind: 'captured', castle: CASTLE, bell: 130, hold: 20 });
const other = { id: 'b:1', kind: 'battle', bell: 155, text: 'A battle' };
const LOST = { state: 'lost', bell: 157 };

test('Q-V373-1 (a): with a result the goal warnings told before it are over; captures and other notices are not', () => {
  const feed = [other, lostOwn, two, full, took].map(x => ({ ...x, at: 1000 }));
  assert.equal(endWarnings(feed, null), feed, 'no result: the same feed');
  const after = endWarnings(feed, LOST);
  assert.deepEqual(after.map(x => !!x.over), [false, true, true, true, false]);
  assert.equal(endWarnings(after, LOST), after, 'marked once: the same feed the next poll (no redraw asked)');
  assert.equal(endWarnings(after, { state: 'won', bell: 160 }), after);
  // (a warning told at a turn past the result's own bell — the judge confirms a few turns late — is before the page knew it)
  const late = endWarnings([{ ...full, bell: 160 }], LOST);
  assert.equal(late[0].over, true);
});

test('Q-V373-1 (a): the notice stack closes them (liveToasts), the list keeps them greyed (renderCentre .feed-over), EN + JA', () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    const now = 2000, feed = [other, full, took].map(x => ({ ...x, at: now - 1000, text: x.words?.[l] ?? x.text }));
    assert.deepEqual(liveToasts(feed, { now }).map(x => x.id), [other.id, full.id, took.id], `${l}: before the end the warning is a notice`);
    const ended = endWarnings(feed, LOST);
    const live = liveToasts(ended, { now });
    assert.deepEqual(live.map(x => x.id), [other.id, took.id], `${l}: after the end it is closed`);
    assert.ok(!live.some(x => /wins in|後に勝利/.test(x.text)), `${l}: no "wins in N turns" on screen`);
    const list = String(renderCentre(ended));
    const want = l === 'en' ? TEXT.en.warnFull('Dunmar', 3, 18) : full.words.ja;
    assert.ok(list.includes(want.replace(/'/g, '&#39;').replace(/"/g, '&quot;')) || list.includes(want), `${l}: the list still has "${want}"`);
    assert.equal((list.match(/class="feed-goal feed-over"/g) ?? []).length, 1, `${l}: greyed`);
    assert.equal((list.match(/class="feed-goal"/g) ?? []).length, 1, `${l}: the capture is not greyed`);
    assert.match(list, /class="feed-battle"/);
  }
});

test('Q-V373-1 (a): the source — the goal card\'s poll closes them once the result is read; the list greys .feed-over', () => {
  const src = read('../demo/src/goalhud.mjs');
  assert.match(src, /if \(FS\?\.feed && end\) \{ const f = endWarnings\(FS\.feed, end\); if \(f !== FS\.feed\) \{ FS\.feed = f; invalidate\?\.\('panel'\); \} \}/);
  assert.ok(src.indexOf('endWarnings(FS.feed, end)') < src.indexOf("FS.demoEnded = end; invalidate?.('all')"));
  const css = read('../../permutation-server/web/frontier/frontier.css');
  assert.match(css, /\.feed-list li\.feed-over \{ opacity: \.55; \}/);
  // (no "AI" wording, no season wording added)
  const fn = src.slice(src.indexOf('export function endWarnings'), src.indexOf('export const WARNING'));
  assert.doesNotMatch(fn, /\bAI\b|season/i);
});
