// (loud-keeper, 2026-12-25) The page says when the world's turns are resolved late, or not at all. World 4's turns stood
// still for days: the clock went on, the map kept its last picture, orders to hosts were refused, and no line of the page
// said why. The record is the herald's (`/h/season` `settling`; Rust: crates/herald/src/settling.rs). Pure functions: no
// browser, no port, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { endedBannerView, launcherLostBannerView, settlingBannerView, settlingOf, staleBannerView } from '../../permutation-server/web/frontier/stale-banner.mjs';
import { notOpenBannerView } from '../../permutation-server/web/frontier/world-not-open.mjs';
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

test('a part of the provinces is late: said from one in ten on, though the middle one is resolved in time', () => {
  const part = (lateProvinces, provinces = 67) => settlingBannerView(record({ state: 'ok', turn: 80, settledThrough: 78, lateProvinces, provinces }));
  setLang('ja');
  assert.deepEqual(part(33), { hidden: false, reread: false, settling: 'part',
    text: '一部の州で、ターンの決着が遅れています（67 州のうち 33 州）。その州では、戦いの結果は遅れて出て、進軍と編成は通らないことがあります。' });
  assert.deepEqual([0, 6, 7].map(n => part(n).hidden), [true, true, false]);
  assert.equal(part(1, 7).settling, 'part', 'a small world');
  for (const [late, all] of [[null, 67], ['33', 67], [-1, 67], [1.5, 67], [33, null], [33, '67'], [0, 0]]) assert.deepEqual(part(late, all), HIDDEN, `${late} of ${all}`);
  setLang('en');
  try {
    assert.equal(part(33).text, 'Turn results are late in some provinces (33 of 67). There, battle results come late, and marches and forming hosts may be refused.');
  } finally { setLang('ja'); }
});

test('the server cannot read the world: said after five minutes, whatever the turns looked like then', () => {
  const unread = (unreadSecs, over = { state: 'ok', turn: 80, settledThrough: 78, lateProvinces: 0 }) => settlingBannerView({ ...record(over), unreadSecs });
  setLang('ja');
  assert.deepEqual(unread(754), { hidden: false, reread: false, settling: 'unread',
    text: 'サーバーが 12 分以上、世界の最新の状態を読めていません。いま見えているのはそのときのもので、再読み込みしても変わりません。' });
  assert.equal(unread(754, {}).settling, 'unread', 'stopped, as far as it is known');
  assert.equal(settlingBannerView({ settling: null, unreadSecs: 754 }).settling, 'unread', 'a herald that has not read it once since its start');
  for (const n of [0, 299, null, undefined, '754', -754, 754.5, Infinity]) assert.deepEqual(unread(n), HIDDEN, String(n));
  setLang('en');
  try {
    const en = unread(300).text;
    assert.equal(en, 'The server has not been able to read the latest state of the world for 5 minutes or more. What you see is from then, and reloading does not change it.');
    assert.doesNotMatch(en, BANNED_EN);
  } finally { setLang('ja'); }
});

test('what stands on the line already stays, but "reload" gives way where a reload changes nothing', () => {
  const delay = staleBannerView({ stale: { stale: true, behind: 75 } });
  const lines = { stopped: record(), unread: { unreadSecs: 754 }, behind: record({ state: 'behind', turn: 80, settledThrough: 72 }), part: record({ state: 'ok', turn: 80, settledThrough: 78 }) };
  for (const [name, r] of Object.entries(lines)) {
    assert.equal(settlingBannerView(r).settling, name);
    assert.equal(settlingBannerView(r, HIDDEN).settling, name, 'nothing stands there');
    assert.deepEqual(settlingBannerView(r, delay), name === 'stopped' || name === 'unread' ? settlingBannerView(r) : delay, name);
    // (the world ended, its start service is gone, it is not open yet, and a local play, whose page must not be reloaded)
    for (const standing of [endedBannerView(), launcherLostBannerView(), notOpenBannerView({}), staleBannerView({ stale: { stale: true, behind: 75 }, localPlay: true })]) {
      assert.equal(settlingBannerView(r, standing), standing, `${name}: ${standing.text}`);
    }
  }
  assert.equal(settlingBannerView(record({ state: 'ok', turn: 10, settledThrough: 8, lateProvinces: 0 }), delay), delay);
});

test('all well, no word from the herald, or a word it does not know: no banner', () => {
  assert.deepEqual(settlingBannerView(record({ state: 'ok', turn: 10, settledThrough: 8, lateProvinces: 0 })), HIDDEN);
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
  assert.equal((await read({ ...season, settling: block(), unreadSecs: 754 })).settling, 'unread');
  assert.deepEqual(await read({ ...season, settling: block({ state: 'ok', settledThrough: 1794, lateProvinces: 0 }), unreadSecs: 2 }), HIDDEN);
});
