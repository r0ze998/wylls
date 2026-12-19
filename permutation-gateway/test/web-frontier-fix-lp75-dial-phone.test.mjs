// fix-lp75 — loop-play75 LP75-3, owner question Q-LP75-3 ★(a):
//   phone (390x844, 667x375; EN and JA): the turn dial's short real-time line ("≈8 s real" / 「実時間≈8秒」, Q-EUA2-4) stood at
//   y 62–70, half under the bell / hourglass button of the 72 px face, so fix-lp75 hid it on every phone.
// lane-d-catchup (owner Q-MT-1, 12-09 07:32): with typography-pass (#503, Q-TP-5 (a)) the upright phone's face is 88 px and the
//   line is 11 px — it is drawn there again (11 px allowed for this dial line only). A phone held sideways keeps the 72 px face
//   and leaves the line off it (Q-TP2-1 (b)). The dial's screen-reader text keeps the whole real length on every screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ST from '../../permutation-server/web/frontier/seasonterms.mjs';
import { dialMarkup } from '../../permutation-server/web/frontier/app.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');

test('LP75-3 / Q-MT-1: an upright phone draws the "≈N s real" line at 11 px on its larger face; a sideways phone does not', () => {
  // one line under the time, 11 px (--t0) on every screen that draws it
  assert.match(css, /\n\.dial-real \{ flex-basis: 100%; text-align: center; margin-top: 2px; font-size: var\(--t0\); opacity: \.9; \}\n/);
  assert.match(css, /\n  --t0: 11px;/);
  // fix-lp75's "hidden on every phone" rule is gone (Q-MT-1)
  assert.doesNotMatch(css, /@media \(max-width: 759px\) \{ \.dial-real \{ display: none; \} \}/);
  // the upright phone (≤ 759 px): the face grows 16 px (88 px) and the line sits closer — it is drawn
  const phone = css.indexOf('\n  .dial { width: calc(var(--dial) + 16px); height: calc(var(--dial) + 16px); }\n');
  assert.ok(phone > 0, 'the upright phone face is 72 + 16 px');
  assert.ok(css.indexOf('  .dial-word { margin-top: 1px; } .dial-real { margin-top: 0; }\n', phone) > phone);
  // the sideways phone (Q-TP2-1 (b)): 72 px face, the line off the face
  const side = css.indexOf('\n@media (max-width: 759px) and (orientation: landscape) and (max-height: 500px) and (pointer: coarse) {\n  .dial { width: var(--dial); height: var(--dial); }\n  .dial-real { display: none; }\n');
  assert.ok(side > phone, 'the sideways rule hides it, after the upright one');
  // (Q-LPT-4 (a)) the upright phone hides the JA word 「実時間」 only, inside the same block as its face rule
  assert.ok(css.indexOf('  .dr-pre { display: none; }', phone) > phone && css.indexOf('  .dr-pre { display: none; }', phone) < side);
  assert.equal((css.match(/\.dr-pre\b/g) ?? []).length, 1);
  // nothing else in the sheet sizes, shows or hides it
  assert.equal((css.match(/\.dial-real\b/g) ?? []).length, 3);
});

test('LP75-3: the screen reader keeps the real length on every screen (EN/JA) — the markup is unchanged', () => {
  try {
    ST.setTermsPace(() => 50);
    for (const [l, hidden, short] of [['en', ' (about 8 seconds in real time)', '≈8 s real'], ['ja', '（実時間で約 8 秒）', '実時間≈8秒']]) {
      setLang(l);
      const dial = [].concat(dialMarkup({ bell: 74, secondsLeft: 400 })).join('');
      assert.ok(dial.includes(`<span class="visually-hidden">${hidden}</span>`), `${l}: ${dial}`);
      // (live-playtest-1215, Q-LPT-4 (a): JA puts 「実時間」 in a span the upright phone hides — the face reads 「≈8秒」)
      const drawn = l === 'ja' ? `<span class="dr-pre">実時間</span>${short.slice(3)}` : short;
      assert.ok(dial.endsWith(`<span class="dial-word dial-real" aria-hidden="true">${drawn}</span>`), `${l}: ${dial}`);
    }
  } finally { ST.setTermsPace(() => 1); setLang('ja'); }
});
