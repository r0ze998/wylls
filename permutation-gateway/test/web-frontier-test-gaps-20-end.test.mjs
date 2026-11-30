// test-gaps-20 (#373 demo-endgame-notices; verify-pr373 F-1 / B7): the castle step's "train a new host" numbers are the
// guide's (PLAY-DEMO EN + JA: "rest more than 5 turns", "at least 200 troops"); a change of either needs both guides changed too.
// #373's own test reads CASTLE_SOON_TURNS and CASTLE_NEW_HOST from the module, so a changed constant kept it green
// (verify-pr373 B7: 5 → 4 passed). Key-free: two constants and the two guides read as text.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { CASTLE_SOON_TURNS, CASTLE_NEW_HOST } from '../../permutation-server/web/frontier/hud/guide.mjs';

afterEach(() => setLang('ja'));
const doc = f => readFileSync(new URL(`../../docs/frontier/${f}`, import.meta.url), 'utf8');

test('the castle step\'s numbers are the guide\'s: rest more than 5 turns, stores for at least 200 troops (EN + JA)', () => {
  assert.equal(CASTLE_SOON_TURNS, 5);
  assert.equal(CASTLE_NEW_HOST, 200);
  const en = doc('PLAY-DEMO.md').replace(/\s+/g, ' '), ja = doc('PLAY-DEMO.ja.md').replace(/\s+/g, ' ');
  assert.ok(en.includes(`When every host you have must rest more than ${CASTLE_SOON_TURNS} turns before it can march`), 'EN guide: the rest');
  assert.ok(en.includes(`your stores pay for at least ${CASTLE_NEW_HOST} troops, the step's button is "Train a new host for the castle"`), 'EN guide: the stores');
  assert.ok(ja.includes(`進軍できるまで ${CASTLE_SOON_TURNS} ターンより長く休む必要があり`), 'JA guide: the rest');
  assert.ok(ja.includes(`蔵が ${CASTLE_NEW_HOST} 兵以上を`), 'JA guide: the stores');
});
