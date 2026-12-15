import assert from 'node:assert/strict';
import test from 'node:test';
import { browserId, createPlayCount, landingRef } from '../src/playcount.mjs';
import { handle, memoryStore, record, sanitize, summarize } from './api/play.js';

function mem() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

test('sanitize keeps start and finish, drops anything else', () => {
  assert.deepEqual(sanitize({ event: 'start', id: 'ab'.repeat(8), ref: 'reddit', ts: 1, lang: 'en' }), { event: 'start', id: 'ab'.repeat(8), ref: 'reddit' });
  assert.equal(sanitize({ event: 'finish', id: 'cd'.repeat(8), ref: 'a b/../x', lang: 'ja' }).ref, 'ab..x');
  assert.equal(sanitize({ event: 'visit', id: 'ab'.repeat(8) }), null);
  assert.equal(sanitize({ event: 'start', id: 'short' }), null);
  assert.equal(sanitize({ event: 'start', id: 'ab'.repeat(8), ts: 'now' }), null);
});

test('one browser counts once per day and per ref', async () => {
  const store = memoryStore();
  const now = Date.parse('2026-12-15T03:00:00Z');
  const id = '0123456789abcdef';
  await record(store, { event: 'start', id, ref: 'reddit' }, now);
  await record(store, { event: 'start', id, ref: 'reddit' }, now);
  await record(store, { event: 'finish', id, ref: 'reddit' }, now);
  await record(store, { event: 'start', id: 'fedcba9876543210', ref: '' }, now);
  await record(store, { event: 'start', id, ref: 'old' }, now - 40 * 86400000);
  const sum = await summarize(store, 14, now);
  assert.equal(sum.configured, true);
  assert.deepEqual(sum.days, [{
    day: '2026-12-15', start: 2, finish: 1,
    refs: { '-': { start: 1, finish: 0 }, reddit: { start: 1, finish: 1 } },
  }]);
  assert.equal(JSON.stringify(sum).includes(id), false);
});

test('POST and GET no-op when storage is not configured', async () => {
  const post = await handle({ method: 'POST', url: '/api/play', body: JSON.stringify({ event: 'start', id: 'ab'.repeat(8), ref: 'x', ts: 1, lang: 'en' }) }, { store: null });
  assert.equal(post.status, 200);
  assert.deepEqual(JSON.parse(post.body), { ok: true, stored: false });
  const get = await handle({ method: 'GET', url: '/api/play?days=7' }, { store: null });
  assert.deepEqual(JSON.parse(get.body), { ok: true, configured: false, days: [] });
  const bad = await handle({ method: 'POST', url: '/api/play', body: '{' }, { store: null });
  assert.equal(bad.status, 400);
});

test('the client posts start and finish once and never throws', () => {
  const storage = mem();
  const posts = [];
  const send = createPlayCount({
    url: 'https://wylls-site.vercel.app/api/play', storage, search: '?ref=Reddit!',
    lang: () => 'ja', now: () => 10, rand: () => 0xabc, post: (url, body) => posts.push({ url, body }),
  });
  assert.equal(landingRef(storage, ''), 'Reddit');
  send('start'); send('start'); send('finish'); send('nope');
  assert.equal(posts.length, 2);
  const start = JSON.parse(posts[0].body);
  assert.equal(start.event, 'start');
  assert.equal(start.ref, 'Reddit');
  assert.equal(start.lang, 'ja');
  assert.equal(start.ts, 10);
  assert.match(start.id, /^[0-9a-f]{16}$/);
  assert.equal(browserId(storage, () => 1), start.id);
  assert.equal(JSON.parse(posts[1].body).event, 'finish');
  assert.doesNotThrow(() => createPlayCount({ url: 'https://example.test/play', storage: mem(), post: () => { throw new Error('down'); } })('start'));
});

test('no endpoint means no request and no storage write', () => {
  const storage = mem();
  let called = 0;
  const send = createPlayCount({ url: '', storage, search: '?ref=x', post: () => { called++; } });
  send('start');
  assert.equal(called, 0);
  assert.equal(storage.getItem('wylls-play-id'), null);
  assert.equal(storage.getItem('wylls-play-ref'), null);
});
