// fix-lp75 — loop-play75 LP75-3, owner question Q-LP75-3 ★(a) (awaiting r0ze's answer; draft PR):
//   phone (390x844, 667x375; EN and JA): the turn dial's short real-time line ("≈8 s real" / 「実時間≈8秒」, Q-EUA2-4) stood at
//   y 62–70, half under the bell / hourglass button. On a phone (≤ 759 px, the page's phone layout) it is not drawn; the
//   dial's screen-reader text keeps the whole real length. Wide screens are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ST from '../../permutation-server/web/frontier/seasonterms.mjs';
import { dialMarkup } from '../../permutation-server/web/frontier/app.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');

test('LP75-3: on a phone the dial does not draw the "≈N s real" line; wide screens still do', () => {
  assert.match(css, /\n@media \(max-width: 759px\) \{ \.dial-real \{ display: none; \} \}\n/);
  // the wide rule is as it was (one line under the time)
  assert.match(css, /\n\.dial-real \{ flex-basis: 100%; text-align: center; margin-top: 2px; font-size: 8px; opacity: \.9; \}\n/);
  // nothing else in the sheet shows it again on a phone
  assert.equal((css.match(/\.dial-real\b/g) ?? []).length, 2);
});

test('LP75-3: the screen reader keeps the real length on every screen (EN/JA) — the markup is unchanged', () => {
  try {
    ST.setTermsPace(() => 50);
    for (const [l, hidden, short] of [['en', ' (about 8 seconds in real time)', '≈8 s real'], ['ja', '（実時間で約 8 秒）', '実時間≈8秒']]) {
      setLang(l);
      const dial = [].concat(dialMarkup({ bell: 74, secondsLeft: 400 })).join('');
      assert.ok(dial.includes(`<span class="visually-hidden">${hidden}</span>`), `${l}: ${dial}`);
      assert.ok(dial.endsWith(`<span class="dial-word dial-real" aria-hidden="true">${short}</span>`), `${l}: ${dial}`);
    }
  } finally { ST.setTermsPace(() => 1); setLang('ja'); }
});
