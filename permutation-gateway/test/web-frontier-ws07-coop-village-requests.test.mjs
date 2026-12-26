// (2026-11-17) WRITTEN ONLY, NOT RUN. The village card shows the requests TO THIS VILLAGE from 01's board view
// (/coop/view): only this world's, only this village's, in 01's own fulfilment words; not read or not readable is said as
// such (never "none"), and an answer for another world or an older read is dropped. No board, no network: fakes only.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as CB from '../../permutation-server/web/frontier/hud/coopboard.mjs';
import { renderCoopSlot } from '../../permutation-server/web/frontier/hud/coopentry.mjs';

const PROG = 'Frnt1111111111111111111111111111111111111111';
const cfg = (seasonId, programId = PROG) => ({ season: { programId, seasonId }, page: CB.BOARD_PAGE });
const FS = (over = {}) => ({ season: { seasonId: 7n }, pin: { programId: PROG }, holdings: [{ p: 2, q: -1, site: 3, gen: 4 }], activeHolding: 0, ...over });
const req = (over = {}) => ({ id: 'r', ctx: { programId: PROG, seasonId: '7' }, to: { p: 2, q: -1, site: 3, gen: 4 }, stateNow: 'open', fulfilment: { status: 'none' }, ...over });
const json = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const board = cfg => ({ read: 'ok', config: cfg });

test('probeView: read only a view whose every request has the shape 01 writes', async () => {
  const f = body => async () => json(200, body);
  assert.deepEqual(await CB.probeView({ fetch: f({ requests: [req()] }) }), { read: 'ok', requests: [req()] });
  assert.deepEqual(await CB.probeView({ fetch: async () => json(503, {}) }), { read: 'unread', code: 'HTTP503' });
  assert.deepEqual(await CB.probeView({ fetch: async () => { throw new TypeError('down'); } }), { read: 'unread', code: 'network' });
  for (const bad of [{}, { requests: 'x' }, { requests: [req({ ctx: null })] }, { requests: [req({ to: { p: 2, q: -1, site: 3 } })] }, { requests: [req({ fulfilment: {} })] }]) {
    assert.deepEqual(await CB.probeView({ fetch: f(bad) }), { read: 'unread', code: 'BadView' }, JSON.stringify(bad));
  }
});

test('villageRequests: this world and this village only, in 01\'s words; not read is never "none"', () => {
  const b = board(cfg('7'));
  assert.deepEqual(CB.villageRequests(FS(), b, null).lines, ['この村あての依頼を読み込んでいます…']);
  assert.deepEqual(CB.villageRequests(FS(), b, { read: 'unread', code: 'HTTP502' }).lines, ['この村あての依頼を読み込めませんでした（HTTP502）']);
  assert.deepEqual(CB.villageRequests(FS(), b, { read: 'ok', requests: [] }).lines, ['この村あての依頼はありません']);
  const v = { read: 'ok', requests: [
    req({ id: 'a', fulfilment: { status: 'fulfilled' } }), req({ id: 'b', stateNow: 'expired', fulfilment: { status: 'undetermined' } }),
    req({ id: 'c', fulfilment: { status: 'none' } }),
    req({ id: 'other-village', to: { p: 2, q: -1, site: 3, gen: 5 } }), req({ id: 'other-site', to: { p: 2, q: -1, site: 1, gen: 4 } }),
    req({ id: 'old-season', ctx: { programId: PROG, seasonId: '6' } }), req({ id: 'other-program', ctx: { programId: 'Othr1111111111111111111111111111111111111', seasonId: '7' } }),
  ] };
  assert.deepEqual(CB.villageRequests(FS(), b, v).lines, ['この村あての依頼 3 件（受付中 2）', '依頼量に届いた（下限で証明）1・判定できない\u00a01・届かなかった\u00a00・まだ隊商がない\u00a01']);
  // not available (another Season, no village): nothing is said under the button
  assert.equal(CB.villageRequests(FS({ season: { seasonId: 8n } }), b, v), null);
  assert.equal(CB.villageRequests(FS({ holdings: [] }), b, v), null);
});

// (2026-11-17, second tip; WRITTEN ONLY, NOT RUN)
test('a board whose config names no program counts nothing (cannot be checked); its link still opens as before', () => {
  const noProgram = board({ season: { seasonId: '7' }, page: CB.BOARD_PAGE });
  const v = { read: 'ok', requests: [req(), req({ id: 'x', ctx: { programId: 'Othr1111111111111111111111111111111111111', seasonId: '7' } })] };
  assert.deepEqual(CB.villageRequests(FS({ pin: {} }), noProgram, v).lines, ['この村あての依頼が、この世界のものか確かめられません']);
  assert.deepEqual(CB.boardState(FS({ pin: {} }), noProgram), { available: true }, 'the link is unchanged');
});

test('a fulfilment status that is not one of 01\'s four is counted as cannot be judged, never dropped or reached', () => {
  const v = { read: 'ok', requests: [req({ id: 'a', fulfilment: { status: 'fulfilled' } }), req({ id: 'b', fulfilment: { status: 'something-new' } }), req({ id: 'c', fulfilment: { status: '' } })] };
  assert.deepEqual(CB.villageRequests(FS(), board(cfg('7')), v).lines, ['この村あての依頼 3 件（受付中 3）', '依頼量に届いた（下限で証明）1・判定できない\u00a02・届かなかった\u00a00・まだ隊商がない\u00a00']);
});

test('the card: the view is read when the card asks, said under the button, and an older or other-world answer is dropped', async () => {
  const timers = { setTimeout: () => null, clearTimeout: () => {} };
  let season = '7', views = [];
  const fetch = async url => {
    if (url.endsWith('/coop/config')) return json(200, cfg(season));
    return new Promise(r => views.push(body => r(json(200, body))));   // each view answer is released by the test
  };
  let changed = 0;
  const off = CB.installCoopBoard({ fetch, timers, changed: () => { changed++; } });
  try {
    // (p2-w4-console-noise-cleanup: the board is read from the slot's first draw for a viewer with a village)
    assert.equal(String(renderCoopSlot(FS())), '');
    await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0));
    assert.equal(changed, 1);
    assert.match(String(renderCoopSlot(FS())), /この村あての依頼を読み込んでいます…/, 'asked: loading, never "none"');
    assert.equal(views.length, 1, 'one read');
    String(renderCoopSlot(FS()));
    assert.equal(views.length, 1, 'not asked again while in flight');
    views[0]({ requests: [req({ fulfilment: { status: 'fulfilled' } })] });
    await new Promise(r => setTimeout(r, 0));
    assert.equal(changed, 2, 'the card is drawn again when the view comes');
    assert.match(String(renderCoopSlot(FS())), /この村あての依頼 1 件（受付中 1）/);
  } finally { off(); }
  // a view that comes after stop changes nothing
  assert.equal(String(renderCoopSlot(FS())), '');
});

// (2026-11-17, sends; WRITTEN ONLY, NOT RUN) the sends of this village's requests, by the outcome the board checked
test('the sends: counted by 01\'s outcome; anything not known stays not known; no line without sends', () => {
  const z = status => ({ walletSig: status, outcome: { status } });
  const v = { read: 'ok', requests: [
    req({ id: 'a', sendings: [z('landed'), z('failed'), z('expired')] }),
    req({ id: 'b', sendings: [z('mismatch'), z('seq-taken'), z('unknown'), z('something-else')] }),
    req({ id: 'other-village', to: { p: 9, q: 9, site: 1, gen: 1 }, sendings: [z('landed')] }),
  ] };
  const lines = CB.villageRequests(FS(), board(cfg('7')), v).lines;
  assert.equal(lines[2], '送信\u00a07：記録された\u00a01・断られた\u00a01・期限切れ\u00a01・確かめが要る\u00a02・まだ確かめられない\u00a02');
  assert.equal(CB.villageRequests(FS(), board(cfg('7')), { read: 'ok', requests: [req()] }).lines.length, 2, 'no sends: no line');
});

test('probeView: a send without its outcome is not read', async () => {
  assert.deepEqual(await CB.probeView({ fetch: async () => json(200, { requests: [req({ sendings: [{ walletSig: 'x' }] })] }) }), { read: 'unread', code: 'BadView' });
  assert.equal((await CB.probeView({ fetch: async () => json(200, { requests: [req({ sendings: [] })] }) })).read, 'ok');
});

// (2026-11-17, the entry's world; WRITTEN ONLY, NOT RUN) the card's link carries this page's world; none when unknown
test('boardHref: the village with the page\'s own program and Season; no world sent when the page cannot name one', () => {
  const b = board(cfg('7'));
  assert.equal(CB.boardHref(FS(), b), `${CB.BOARD_PAGE}?to=${encodeURIComponent('2,-1,3,4')}&program=${PROG}&season=7`);
  assert.equal(CB.boardHref(FS({ pin: {} }), b), `${CB.BOARD_PAGE}?to=${encodeURIComponent('2,-1,3,4')}`, 'no program: no world');
  assert.equal(CB.boardHref(FS({ season: null }), b), `${CB.BOARD_PAGE}?to=${encodeURIComponent('2,-1,3,4')}`, 'no Season: no world');
});

// (2026-11-17, one request; WRITTEN ONLY, NOT RUN) each counted request can be opened on the board itself
test('links: only the requests counted (this world, this village), open first, at most five, the id encoded', () => {
  const b = board(cfg('7'));
  const v = { read: 'ok', requests: [
    req({ id: 'closed-1', stateNow: 'expired', fulfilment: { status: 'fulfilled' } }),
    req({ id: 'a b&c', fulfilment: { status: 'none' } }),
    ...[2, 3, 4, 5, 6].map(n => req({ id: `open-${n}` })),
    req({ id: 'other-village', to: { p: 9, q: 9, site: 1, gen: 1 } }),
    req({ id: 'other-season', ctx: { programId: PROG, seasonId: '6' } }),
  ] };
  const d = CB.villageRequests(FS(), b, v);
  assert.equal(d.links.length, 5, 'at most five');
  assert.ok(d.links.every(x => !['other-village', 'other-season', 'closed-1'].includes(x.id)), 'open ones first; never another village or world');
  const ab = d.links.find(x => x.id === 'a b&c');
  assert.equal(ab.href, `${CB.BOARD_PAGE}?to=${encodeURIComponent('2,-1,3,4')}&program=${PROG}&season=7&request=${encodeURIComponent('a b&c')}`);
  assert.match(ab.text, /を板で開く（受付中・まだ隊商がない）/);
  // no world for this page: no link at all (the board could not check the request against it)
  assert.deepEqual(CB.villageRequests(FS({ pin: {} }), board({ season: { seasonId: '7' }, page: CB.BOARD_PAGE }), v).links, undefined, 'no program: the cannot-be-checked line, no links');
  assert.equal(CB.boardHref(FS({ pin: {} }), b, 'x').includes('&request='), false);
});

test('the slot draws the links as same-origin paths only, in a new tab, with their text escaped', async () => {
  const { registerCoopEntry } = await import('../../permutation-server/web/frontier/hud/coopentry.mjs');
  const off = registerCoopEntry({ id: 't', title: () => 'T', state: () => ({ available: true }), open: () => {},
    detail: () => ({ lines: ['l'], links: [{ href: '/ws01/x?request=a%26b', text: '<b>x</b>' }, { href: '//evil.example/x', text: 'no' }, { href: 'https://evil.example', text: 'no' }] }) });
  try {
    const h = String(renderCoopSlot(FS()));
    assert.match(h, /<a class="btn small" href="\/ws01\/x\?request=a%26b" target="_blank" rel="noopener">/);
    assert.doesNotMatch(h, /evil\.example/);
    assert.doesNotMatch(h, /<b>x<\/b>/, 'the text is escaped');
  } finally { off(); }
});
