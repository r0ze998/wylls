// fix-lp75 — loop-play75 LP75-2 / D-loop-play75-1, owner question Q-LP75-2 ★(a) (awaiting r0ze's answer; draft PR):
//   desktop: Esc in a building's tile pick gives back the Build fan round the village, and the Travelers / Relations
//   buttons stay hidden while it stands (they find no open map beside it — travelhud.mjs). The behaviour is kept; the
//   guide's §6 sentence said they were back as soon as the pick ended by Esc. It now says when they come back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = f => readFileSync(new URL(`../../docs/frontier/${f}`, import.meta.url), 'utf8').replace(/\s*\n\s*/g, ' ');

test('LP75-2: PLAY-DEMO §6 says the buttons come back once they find open map — at once after a pick or Cancel; after Esc on a wide screen, once the fan closes — EN', () => {
  const en = doc('PLAY-DEMO.md');
  assert.doesNotMatch(en, /When the pick ends — a tile picked, \*\*Cancel\*\* or Esc — the buttons are back/);
  assert.match(en, /When the pick ends the buttons come back as soon as they find open map: at once after a tile is picked or \*\*Cancel\*\*\. On a wide screen Esc gives back the Build card; when that is the fan of cards round the village, the buttons stay aside until the fan closes \(a second Esc or its ✕\)\./);
});

test('LP75-2: PLAY-DEMO §6 — JA', () => {
  const ja = doc('PLAY-DEMO.ja.md').replace(/ (?=[^\x00-\x7f])|(?<=[^\x00-\x7f]) /g, '');
  assert.doesNotMatch(ja, /マスを選ぶ・「やめる」・Escで選び終わるとボタンは戻ります。/);
  assert.match(ja, /マス選びが終わると、ボタンは地図のあいた所が見つかりしだい戻ります。マスを選ぶか「やめる」ならすぐです。広い画面のEscは「建てる」のカードに戻り、それが村のまわりの扇のときは、扇を閉じる（もう一度Escか✕）までボタンは出ません。/);
});
