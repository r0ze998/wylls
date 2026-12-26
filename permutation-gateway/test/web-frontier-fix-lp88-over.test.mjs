// fix-lp88 — LP88-8 (loop-play88), built as owner question Q-FLP88-2's ★(a) and WAITING for r0ze's answer (its own commit):
//   after the demo's result the dial stands at the result's turn ("Turn 152 · Game Over", fix-lp75) while the notices kept
//   counting — a new Summary "Turn 158 in brief: 1 clash · 1 march update", and the turn's own card headed "This turn ·
//   Turn 107" under "Turn 105 Game Over". Two turn numbers on one screen read as a bug. In the spirit of Q-LP83-6 (a) and
//   Q-LP86-3 (a): after the result no turn is summed up, and the turn's card stands without its "This turn · Turn N" heading
//   (its rows — an arrival, a battle with "View" — still come: orders go through, the world goes on).
// Key-free: no browser, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as feed from '../../permutation-server/web/frontier/hud/feed.mjs';
import { demoEnded } from '../../permutation-server/web/frontier/onboarding.mjs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const APP = read('../../permutation-server/web/frontier/app.mjs');
const STRIP = { turn: 158, items: [{ id: 'a', kind: 'arrival', p: 1, q: 0, text: 'Your host arrived.' }, { id: 'b', kind: 'battle', p: 1, q: 0, text: 'A clash.', battle: { p: 1, q: 0, bell: 157 } }] };

test('LP88-8: the turn\'s card after the result has its rows and no "This turn · Turn N" heading (EN + JA)', async () => {
  for (const lang of ['en', 'ja']) {
    await setLang(lang);
    const head = lang === 'en' ? 'This turn' : 'このターンのできごと', turn = lang === 'en' ? 'Turn 158' : 'ターン 158';
    const before = String(feed.renderTurnStrip(STRIP, { faction: 0 })), after = String(feed.renderTurnStrip(STRIP, { faction: 0, over: true }));
    assert.ok(before.includes(head) && before.includes(turn), `${lang}: in play the heading stands: ${before.slice(0, 400)}`);
    assert.ok(!after.includes(head) && !after.includes(turn) && !after.includes('toast-stamp') && !after.includes('toast-kind'), `${lang}: ${after.slice(0, 400)}`);
    // the rows, their "View" / "Report" and the close button are as before
    for (const part of ['class="toast turn-strip"', 'data-act="turn-dismiss"', 'Your host arrived.', 'A clash.', 'data-act="battle-play"', 'data-act="report-open"', 'data-act="turn-go"']) assert.ok(after.includes(part), `${lang}: ${part}`);
    assert.equal(after.split('<li class="turn-row').length - 1, 2);
    // nothing else changed: with the heading taken out of the play's card the two are the same markup
    assert.equal(before.replace(/<span class="toast-kind">.*?<\/span><\/span><\/span>/s, '</span>'), after);
  }
  await setLang('ja');
});

test('LP88-8: the page passes the result to the card, and sums up no turn after it', () => {
  assert.ok(APP.includes('feed.renderTurnStrip(strip, { now: turnRowNow(strip), faction: FS.citizen?.faction ?? null, over: !!demoEnded(FS) })'));
  const at = APP.indexOf('    const sum = feed.bellSummary(FS.feed ?? [], feedBell);\n    if (sum && !demoEnded(FS)) items = [sum, ...items];');
  assert.ok(at > 0, 'tickFeed asks demoEnded before a summary joins the notices');
  assert.ok(!APP.includes('    if (sum) items = [sum, ...items];'));
  // the summary itself is unchanged (a real world, and the demo before its result, are summed up as ever)
  const f = [{ id: 'x1', kind: 'battle', bell: 157, text: 'a' }, { id: 'x2', kind: 'march', bell: 157, text: 'b' }];
  const sum = feed.bellSummary(f, 157);
  assert.equal(sum.id, 'sum:157'); assert.equal(sum.kind, 'summary'); assert.deepEqual(sum.items, ['x1', 'x2']);
});

test('LP88-8: only the walletless demo has a result (demoEnded is null in every other world)', () => {
  assert.equal(demoEnded({ sample: { demo: true }, demoEnded: { state: 'lost', bell: 152 } }), 'lost');
  assert.equal(demoEnded({ sample: { demo: true }, demoEnded: { state: 'won', bell: 105 } }), 'won');
  assert.equal(demoEnded({ sample: { demo: true }, demoEnded: null }), null);
  assert.equal(demoEnded({ sample: {}, demoEnded: { state: 'lost', bell: 152 } }), null);
  assert.equal(demoEnded({ demoEnded: { state: 'won', bell: 1 } }), null);
});
