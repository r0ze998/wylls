import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../..');

test('spectate screen player-facing text has no wallet / connect / sign-up words (JA & EN)', () => {
  const spectateSrc = readFileSync(join(ROOT, 'permutation-server/web/frontier/screens/spectate.mjs'), 'utf8');
  const enSrc = readFileSync(join(ROOT, 'permutation-server/web/lang/en-frontier.mjs'), 'utf8');

  assert.doesNotMatch(spectateSrc, /ウォレットなしで/);
  assert.match(spectateSrc, /地図とターンの進み具合を見られます。/);

  assert.doesNotMatch(enSrc, /No wallet needed\./i);
  assert.match(enSrc, /'地図とターンの進み具合を見られます。': 'Watch the map and each turn unfold\.',/);
});
