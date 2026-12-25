// (loud-keeper, 2026-12-25) The page says when the world's turns are resolved late, or not at all. World 4's turns stood
// still for days: the clock went on, the map kept its last picture, orders to hosts were refused, and no line of the page
// said why. The record is the herald's (`/h/season` `settling`; Rust: crates/herald/src/settling.rs). Pure functions: no
// browser, no port, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { settlingBannerView, settlingOf, staleBannerView } from '../../permutation-server/web/frontier/stale-banner.mjs';
import { createHerald } from '../../permutation-server/web/frontier/herald.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

/** The herald's block as it is served (the numbers of World 4 on 2026-12-25, rounded). */
const block = (over = {}) => ({ state: 'stopped', turn: 1796, settledThrough: 108, lagTurns: 1687, provinces: 67, lateProvinces: 67,
  worst: { province: '(2,-7)', settledThrough: 71 }, turnsPerHour: 0, lastSettledAt: 1797786000, ...over });
const record = over => ({ v: 1, settling: block(over) });
const HIDDEN = { hidden: true, text: '', reread: false };
const BANNED_EN = /\bbell \d|\bsecret|beacon|\bsettle[ds]?\b|settlement|\bseed\b|site ticket|keeper|lamport/i;

test('settling stopped: the banner says so with both turns, what does not work, and no reload', () => {
  setLang('ja');
  const ja = settlingBannerView(record());
  assert.deepEqual(ja, { hidden: false, reread: false, settling: 'stopped',
    text: 'ターンの決着が止まっています（いまはターン 1,796、決着はターン 108 まで）。再開するまで、戦いの結果は出ず、進軍と編成は通りません。' });
  setLang('en');
  try {
    const en = settlingBannerView(record());
    assert.equal(en.text, 'Turns are not being resolved (it is turn 1,796; resolved through turn 108). Until this resumes there are no battle results, and marches and forming hosts are refused.');
    assert.doesNotMatch(en.text, BANNED_EN);
    assert.doesNotMatch(en.text, /reload|[぀-ヿ一-鿿（）]/i);
  } finally { setLang('ja'); }
});

test('settling behind: late, not stopped; a world that has resolved nothing yet says that', () => {
  setLang('ja');
  const ja = settlingBannerView(record({ state: 'behind', turn: 80, settledThrough: 72 }));
  assert.equal(ja.text, 'ターンの決着が遅れています（いまはターン 80、決着はターン 72 まで）。追いつくまで、戦いの結果は遅れて出て、進軍と編成は通らないことがあります。');
  assert.equal(ja.settling, 'behind');
  assert.match(settlingBannerView(record({ state: 'behind', turn: 9, settledThrough: -1 })).text, /（いまはターン 9、決着したターンはまだありません）/);
  setLang('en');
  try {
    assert.equal(settlingBannerView(record({ state: 'behind', turn: 80, settledThrough: 72 })).text,
      'Turn results are late (it is turn 80; resolved through turn 72). Until they catch up, battle results come late, and marches and forming hosts may be refused.');
    assert.equal(settlingBannerView(record({ state: 'stopped', turn: 9, settledThrough: -1 })).text,
      'Turns are not being resolved (it is turn 9; none is resolved yet). Until this resumes there are no battle results, and marches and forming hosts are refused.');
  } finally { setLang('ja'); }
});

test('all well, no word from the herald, or a word it does not know: no banner', () => {
  assert.deepEqual(settlingBannerView(record({ state: 'ok', turn: 10, settledThrough: 8 })), HIDDEN);
  for (const r of [null, undefined, {}, { settling: null }, { settling: 'stopped' }, { settling: {} }, record({ state: 'broken' }), record({ turn: '1796' }), record({ turn: -1 }),
    record({ settledThrough: null }), record({ settledThrough: -2 }), record({ settledThrough: 1.5 }), record({ settledThrough: 1797 })]) {
    assert.equal(settlingOf(r), null, JSON.stringify(r));
    assert.deepEqual(settlingBannerView(r), HIDDEN, JSON.stringify(r));
  }
  // (the page's own delay is another matter: unchanged)
  assert.deepEqual(staleBannerView({ stale: { stale: false, behind: 3 } }), HIDDEN);
});

test('from the herald\'s /h/season to the words: the record the page already reads carries the block, no request of its own', async () => {
  const season = JSON.parse(readFileSync(new URL('./fixtures/frontier/season.json', import.meta.url), 'utf8'));
  const read = async body => {
    const asked = [];
    const r = await createHerald({ fetch: async url => { asked.push(String(url)); return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }); } }).season();
    assert.equal(r.ok, true, r.code);
    assert.deepEqual(asked, ['/h/season']);
    return settlingBannerView(r.record);
  };
  assert.deepEqual(await read(season), HIDDEN, 'a herald from before the block: as before');
  assert.equal((await read({ ...season, settling: block() })).settling, 'stopped');
  assert.deepEqual(await read({ ...season, settling: block({ state: 'ok', settledThrough: 1794 }) }), HIDDEN);
});
