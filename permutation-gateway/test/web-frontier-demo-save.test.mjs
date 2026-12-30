// The walletless demo's save (demo/src/save.mjs) and browser notice (demo-polish-2; Q-WD-6, Q-WD-8). Keyless: the
// sample world is made with the keyless viewer and signs nothing; no key is derived or used here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { PAGE_STASH, SAVE_KEY, SAVE_V, SLOT_KEY, WAR_SAVE_KEY, adoptLegacy, createClock, createRecorder, digest, openSlot, readSave, replay, slotKey, validSave, worldOf, ReplayMismatch } from '../demo/src/save.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const web = f => src(`../../permutation-server/web/${f}`);
/** A localStorage stand-in: `quota` characters at most (the browser throws QuotaExceededError past it). */
function memStorage(quota = Infinity) {
  const m = new Map();
  return {
    m,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      const size = [...m].reduce((n, [a, b]) => n + (a === k ? 0 : a.length + b.length), 0) + k.length + String(v).length;
      if (size > quota) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; }
      m.set(k, String(v));
    },
    removeItem: k => { m.delete(k); },
  };
}
/** A clock over a hand-moved "real" time. */
const handClock = () => { let real = 1_000_000; const c = createClock(() => real); return { c, move: ms => { real += ms; } }; };
const sampleWorld = async wall => createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, turn: 12, delay: 3, landMs: 400, wall });
const stable = live => { const s = live.summary(); return JSON.stringify({ turn: s.turn, into: s.into, me: s.me, neighbours: s.neighbours, territory: s.territory, records: s.records, camp: s.camp, orders: live.orders.length }); };

test('readSave: nothing, a damaged save, another format or world build, and a good one', () => {
  const ls = memStorage(), id = 'abc';
  assert.deepEqual(readSave(ls, id), { status: 'none' });
  assert.deepEqual(readSave(null, id), { status: 'unavailable' });
  assert.deepEqual(readSave({ getItem() { throw new Error('denied'); } }, id), { status: 'unavailable' });
  for (const bad of ['{', '[]', 'null', '42', JSON.stringify({ v: SAVE_V, world: id, w: -1, events: [] }), JSON.stringify({ v: SAVE_V, world: id, w: 10, events: [{ w: 11, k: 'seen' }] }),
    JSON.stringify({ v: SAVE_V, world: id, w: 10, events: [{ w: 5, k: 'seen' }, { w: 4, k: 'seen' }] }),
    JSON.stringify({ v: SAVE_V, world: id, w: 10, events: [{ w: 5, k: 'post', m: 'POST', p: '/elsewhere', b: null, r: '0' }] }),
    JSON.stringify({ v: SAVE_V, world: id, w: 10, events: [{ w: 5, k: 'other' }] })]) {
    ls.setItem(SAVE_KEY, bad);
    assert.equal(readSave(ls, id).status, 'corrupt', bad);
  }
  ls.setItem(SAVE_KEY, JSON.stringify({ v: SAVE_V, world: 'other', w: 10, events: [] }));
  assert.equal(readSave(ls, id).status, 'old', 'another world build');
  ls.setItem(SAVE_KEY, JSON.stringify({ v: 0, world: id, w: 10, events: [] }));
  assert.equal(readSave(ls, id).status, 'old', 'another format');
  const good = { v: SAVE_V, world: id, w: 10, events: [{ w: 1, k: 'seen' }, { w: 5, k: 'post', m: 'POST', p: '/gw/f/relay', b: '{}', r: '01234567' }] };
  ls.setItem(SAVE_KEY, JSON.stringify(good));
  assert.deepEqual(readSave(ls, id), { status: 'resume', save: good });
  assert.equal(validSave(good), true);
});

test('the clock: held while a POST is taken (nested holds), runs on from where it was held, set by the replay', () => {
  const { c, move } = handClock();
  assert.equal(c.wall(), 0);
  move(500);
  assert.equal(c.wall(), 500);
  assert.equal(c.freeze(), 500);
  move(300);
  assert.equal(c.freeze(), 500, 'a second hold keeps the first reading');
  c.thaw();
  move(100);
  assert.equal(c.wall(), 500, 'still held by the first');
  c.thaw();
  assert.equal(c.wall(), 500, 'runs on from where it was held (the held time is not counted)');
  move(250);
  assert.equal(c.wall(), 750);
  c.set(9_000);
  move(1_000);
  assert.equal(c.wall(), 9_000);
  c.release();
  move(40);
  assert.equal(c.wall(), 9_040);
  c.thaw();
  assert.equal(c.wall(), 9_040, 'a stray thaw changes nothing');
});

test('the recorder: each POST with its clock reading and answer digest, one at a time; a write at every turn change', async () => {
  const ls = memStorage(), { c, move } = handClock();
  const rec = createRecorder({ storage: ls, worldId: 'w1', clock: c });
  const seen = { n: 0, seen() { this.n++; } };
  move(100);
  rec.seen(seen); rec.seen(seen);
  assert.equal(seen.n, 2, 'the world is told each time');
  assert.equal(rec.events.filter(e => e.k === 'seen').length, 1, 'the first reading only is saved');
  let order = [];
  const slow = (name, ms) => () => new Promise(r => setTimeout(() => { order.push(name); r({ ok: true, name }); }, ms));
  move(200);
  const a = rec.post('POST', '/gw/f/relay', '{"a":1}', slow('a', 30));
  move(50);   // (a POST is taken when its turn in the queue comes: both are read at 350, the second after the first thawed)
  const b = rec.post('POST', '/gw/f/relay', '{"b":2}', slow('b', 1));
  assert.deepEqual(await Promise.all([a, b]), [{ ok: true, name: 'a' }, { ok: true, name: 'b' }]);
  assert.deepEqual(order, ['a', 'b'], 'one POST at a time, in the order they came');
  const posts = rec.events.filter(e => e.k === 'post');
  assert.deepEqual(posts.map(e => [e.w, e.b, e.r]), [[350, '{"a":1}', digest({ ok: true, name: 'a' })], [350, '{"b":2}', digest({ ok: true, name: 'b' })]]);
  const saved = JSON.parse(ls.getItem(SAVE_KEY));
  assert.equal(saved.v, SAVE_V); assert.equal(saved.world, 'w1'); assert.equal(saved.events.length, 3);
  // the world reads one time for the whole of a POST, however long it takes (the replay reads that same time)
  const inside = [];
  await rec.post('POST', '/gw/f/relay', '{}', async () => { move(700); inside.push(c.wall()); await new Promise(r => setTimeout(r, 5)); move(300); inside.push(c.wall()); return { ok: true }; });
  assert.deepEqual(inside, [rec.events.at(-1).w, rec.events.at(-1).w], 'the clock is held while the POST is taken');
  // a POST that throws is saved as thrown (the replay must throw the same)
  await assert.rejects(rec.post('POST', '/gw/f/relay', null, () => Promise.reject(new Error('boom'))), /boom/);
  assert.match(rec.events.at(-1).r, /^throw:/);
  // a turn change writes the clock reading
  move(5_000);
  rec.tick(43); const w1 = JSON.parse(ls.getItem(SAVE_KEY)).w;
  move(1_000);
  rec.tick(43); assert.equal(JSON.parse(ls.getItem(SAVE_KEY)).w, w1, 'same turn: no write');
  rec.tick(44); assert.equal(JSON.parse(ls.getItem(SAVE_KEY)).w, w1 + 1_000);
  assert.deepEqual(rec.state(), { on: true, why: null, inputs: 4 });
  // Start over: removed, and nothing written after it
  rec.clear();
  assert.equal(ls.getItem(SAVE_KEY), null);
  rec.tick(45); rec.write();
  assert.equal(ls.getItem(SAVE_KEY), null);
  assert.equal(rec.state().on, false);
});

test('quota-safe: a full storage, or a save past its size, drops the save (a reload then starts fresh) and says so', async () => {
  const ls = memStorage(400), { c } = handClock();
  const rec = createRecorder({ storage: ls, worldId: 'w', clock: c });
  rec.seen({ seen() {} });
  assert.ok(ls.getItem(SAVE_KEY));
  await rec.post('POST', '/gw/f/relay', 'x'.repeat(600), async () => ({ ok: true }));
  assert.equal(ls.getItem(SAVE_KEY), null, 'no half-saved world is left behind');
  assert.deepEqual(rec.state(), { on: false, why: 'full', inputs: 1 });
  const big = createRecorder({ storage: memStorage(), worldId: 'w', clock: c, maxChars: 200 });
  await big.post('POST', '/gw/f/relay', 'y'.repeat(300), async () => ({ ok: true }));
  assert.equal(big.state().why, 'full');
  const none = createRecorder({ storage: null, worldId: 'w', clock: c });
  assert.deepEqual(none.state(), { on: false, why: 'unavailable', inputs: 0 });
  const off = createRecorder({ storage: memStorage(), worldId: 'w', clock: c });
  off.disable('NoEd25519');
  assert.deepEqual(off.state(), { on: false, why: 'NoEd25519', inputs: 0 });
});

test('replay: the sample world made again from its save is the same world at the same clock reading; a differing answer throws', async () => {
  const ls = memStorage(), A = handClock();
  const one = await sampleWorld(A.c.wall);
  const rec = createRecorder({ storage: ls, worldId: 'w', clock: A.c, now: () => 0 });   // (not this machine's clock: three slow seconds between two looks count as a sleep)
  A.move(700);
  rec.seen(one);
  A.move(9 * 12_000 + 345);
  // a POST the keyless world answers (it refuses to sign: a deterministic answer, saved and replayed)
  const r = await rec.post('POST', '/gw/f/relay', JSON.stringify({ tx: 'AAAA' }), () => one.relay('POST', '/gw/f/relay', { tx: 'AAAA' }));
  assert.equal(r.status ?? 200, 200);
  A.move(31 * 12_000 + 77);
  one.summary();
  rec.tick(one.turn());
  const want = stable(one);
  const found = readSave(ls, 'w');
  assert.equal(found.status, 'resume');
  const B = handClock();
  const two = await sampleWorld(B.c.wall);
  await replay(two, found.save, B.c);
  assert.equal(stable(two), want, 'same turn, neighbours, land, log, camp');
  assert.ok(two.turn() >= 42 + 40, `the clock was caught up (turn ${two.turn()})`);
  B.move(12_000);
  assert.equal(two.turn(), one.turn() + 1, 'and it runs on after the replay');
  // a saved answer that does not come again: the world would not be the saved one
  const bad = structuredClone(found.save);
  bad.events.find(e => e.k === 'post').r = 'deadbeef';
  const C = handClock();
  await assert.rejects(replay(await sampleWorld(C.c.wall), bad, C.c), e => e instanceof ReplayMismatch && e.code === 'ReplayMismatch');
});

test('Safari signs the same order differently each time: only the signature differs → the saved game goes on; any other difference, or no signature → it stops as before', async () => {
  // a world whose relay answers as the sample world's does: `{ok, signature}`, the signature another one at every call
  let n = 0;
  const world = (over = () => ({})) => ({ turns: [], seen() {}, async relay(m, p, body) { this.turns.push(body.turn); return { status: 200, body: { ok: true, signature: `sig-${++n}`, slot: 7n, bytes: new Uint8Array([1, 2]), ...over(body) } }; } });
  const ls = memStorage(), A = handClock(), one = world(), rec = createRecorder({ storage: ls, worldId: 'w', clock: A.c });
  rec.seen(one);
  const said = [];
  for (const turn of [1, 2, 3]) { A.move(12_000); said.push((await rec.post('POST', '/gw/f/relay', JSON.stringify({ turn }), () => one.relay('POST', '/gw/f/relay', { turn }))).body.signature); }
  assert.deepEqual(said, ['sig-1', 'sig-2', 'sig-3'], 'the page is given the signature itself');
  const save = readSave(ls, 'w').save, again = async (over, times = 1) => { let w; for (let i = 0; i < times; i++) { w = world(over); await replay(w, save, handClock().c); } return w.turns; };
  assert.deepEqual(await again(undefined, 2), [1, 2, 3], 'read again, and once more: every order is taken again');
  assert.equal(n, 9, 'each time under other signatures');
  // the second order's answer differs in one letter, one number, one byte, one more word, or the relay signed nothing
  for (const [what, body] of [['a refusal', { ok: false, code: 'Insufficient' }], ['one letter', { ok: true, note: 'a' }], ['one number', { slot: 8n }], ['one byte', { bytes: new Uint8Array([1, 3]) }], ['no signature', { signature: undefined }], ['an empty one', { signature: '' }], ['a null one', { signature: null }]]) {
    await assert.rejects(again(b => (b.turn === 2 ? body : {})), e => e instanceof ReplayMismatch && e.index === 2, what);
  }
  // an answer that carries no signature is digested as ever (the AI seat's saved matches: screens/warport.mjs)
  assert.equal(digest({ status: 200, body: { ok: true, track: 'live-1' } }), 'd0a54358');
});

test('read again, or put away, while the saved game is being made again (or before that has begun): the save stays the same game; a page\'s own section kept in that moment too', async () => {
  const world = (at = () => {}) => ({ turns: [], seen() { at('seen'); }, async relay(m, p, body) { this.turns.push(body.turn); at(body.turn); return { status: 200, body: { ok: true } }; } });
  const ls = memStorage(), A = handClock(), one = world(), rec = createRecorder({ storage: ls, worldId: 'w', clock: A.c, key: WAR_SAVE_KEY });
  A.move(300); rec.seen(one);
  for (const turn of [1, 2, 3, 4]) { A.move(12_000); await rec.post('POST', '/gw/f/relay', JSON.stringify({ turn }), () => one.relay('POST', '/gw/f/relay', { turn })); }
  A.move(7_000); rec.write();   // (played on without an order: this time is the game's too)
  const first = readSave(ls, 'w', WAR_SAVE_KEY).save;
  assert.deepEqual([first.w, first.events.length], [55_300, 5]);
  /** What the next load would find: the same inputs, up to the same moment of the war. */
  const same = what => { const x = readSave(ls, 'w', WAR_SAVE_KEY); assert.equal(x.status, 'resume', what); assert.deepEqual([x.save.w, x.save.events], [first.w, first.events], what); return x.save; };
  // the next load: a write before anything was made again (the page is only being read), then one at every input
  const B = handClock(), again = createRecorder({ storage: ls, worldId: 'w', clock: B.c, from: first, key: WAR_SAVE_KEY });
  B.move(40); assert.equal(again.write(), true); same('put away before the first input');
  assert.equal(again.setSection('talk', { v: 1, line: 3 }), true); same('a section kept before the first input');
  const seen = [], two = world(at => { again.write(); same(`put away at input ${at}`); again.setSection('talk', { v: 1, line: at }); same(`a section kept at input ${at}`); seen.push(at); });
  await replay(two, first, B.c);
  assert.deepEqual(seen, ['seen', 1, 2, 3, 4], 'all of the game was made again under these writes');
  assert.equal(B.c.wall(), first.w, 'and its clock stands where it stood');
  // the load after a page put away half-way makes the whole game again, the section with it
  const third = world(), C = handClock(); await replay(third, same('after them all'), C.c);
  assert.deepEqual(third.turns, [1, 2, 3, 4]);
  assert.deepEqual(readSave(ls, 'w', WAR_SAVE_KEY).save.sections, { talk: { v: 1, line: 4 } });
  // and from there the clock runs on in the save as ever
  B.move(2_500); again.write();
  assert.equal(readSave(ls, 'w', WAR_SAVE_KEY).save.w, first.w + 2_500);
});

test('the demo boot: reads answered only after the replay; every POST through the recorder; Start over asks first; no Ed25519 → a keyless world', () => {
  const boot = src('../demo/src/boot.mjs');
  assert.match(boot, /const createLive = opts => makeLive\(\{ \.\.\.opts, wall: CLOCK\.wall, \.\.\.\(NO_KEYS \? \{ keyless: true \} : \{\}\) \}\);/);
  assert.match(boot, /const \{ v, live \} = await ready\(\);/);
  assert.match(boot, /if \(method === 'POST'\) return \(await SAVER\.post\(method, path, bodyText \?\? null, \(\) => live\.relay\(method, path, body\)\)\) \?\? stillRelay\(v, path, method\);/);
  assert.match(boot, /if \(path === '\/h\/season'\) SAVER\.seen\(live\);/);
  // (demo-solo-goal: the result screen's "Play again" — data-demo-reset="now" — starts over without the question; the tag's
  //  Start over still asks)
  assert.match(boot, /if \(b\.getAttribute\('data-demo-reset'\) === 'now' \|\| globalThis\.confirm\(b\.getAttribute\('data-confirm'\) \|\| 'Start over\?'\)\) startOver\(\);/);
  // (online-match: a room's page — ?room= — resumes nothing: its storage is a memory copy, its POSTs go through the room)
  assert.match(boot, /if \(FOUND\.status !== 'resume' \|\| NO_KEYS \|\| ONLINE\) return x;/);
  assert.match(boot, /const r = ONLINE && method === 'POST' \? await \(ONLINE_GATE \? ONLINE_GATE\(url\.pathname, text\) : json\(409, \{ ok: false, code: 'NotStarted' \}\)\) : await route\(method, url, text\);/);
  assert.match(boot, /^import \{ ONLINE_ROOM \} from '\.\/onlinestore\.mjs';$/m);
  assert.match(boot, /try \{ AGAIN = await replay\(x\.live, FOUND\.save, CLOCK\); \} catch \(e\) \{\n\s+log\.errors\.push\(`save: \$\{e\?\.message \?\? e\}`\);\n\s+startOver\('failed'\);/);
  assert.match(boot, /const v = await W\.viewer\(\{ keyless: NO_KEYS \}\);/);
  // the page storage is cleared only for a fresh world
  assert.match(boot, /\} else if \(LS\) \{\n\s+if \(PLAYED\) GUEST\.out\(\); else if \(FOUND\.status === 'old' \|\| FOUND\.status === 'corrupt'\) LS\.removeItem\(KEY\);\n\s+freshStorage\(\);/);
  assert.equal(SAVE_KEY.startsWith('ps-'), false, 'the save is not one of the page keys a fresh world clears');
});

test('the page: the Ed25519 notice replaces the join button in a demo world; the tag has Start over only while saving; EN for each, never "season"', async () => {
  const join = web('frontier/screens/join.mjs'), app = web('frontier/app.mjs');
  assert.match(join, /\$\{demoCrypto \? demoCryptoNotice\(demoCrypto\) : FS\.wallet \? html`<button type="button" class="btn primary nc-btn" data-stable="join-go"/);
  assert.match(join, /const demoCrypto = FS\.sample\?\.demo && typeof FS\.sample\.demo\.crypto === 'string' && FS\.sample\.demo\.crypto !== 'ok' \? FS\.sample\.demo\.crypto : null;/);
  assert.match(app, /const reset = saved \? html`<button type="button" class="sample-reset" data-demo-reset="1" data-confirm="\$\{L`/);
  const { demoCryptoNotice, demoRestoreNote } = await import('../../permutation-server/web/frontier/screens/join.mjs');
  const { setLang } = await import('../../permutation-server/web/lang.mjs');
  try {
    setLang('en');
    const no = String(demoCryptoNotice('NoEd25519'));
    assert.match(no, /data-demo-crypto="NoEd25519"/);
    assert.match(no, /Chrome or Edge 137 or later, Firefox 129 or later, or Safari 17 or later/);
    assert.match(String(demoCryptoNotice('InsecureContext')), /https address/);
    assert.match(String(demoRestoreNote({ save: { restore: 'old' } })), /earlier version of the demo/);
    assert.match(String(demoRestoreNote({ save: { restore: 'corrupt' } })), /couldn(?:'|&#39;)t be loaded/);
    assert.match(String(demoRestoreNote({ save: { restore: 'failed' } })), /data-demo-restore="failed"/);
    // (war-save-split, owner Q-VSW6-3 (b): another war opened beside the war in progress is NOT "an earlier version")
    const beside = String(demoRestoreNote({ war: true, save: { restore: 'beside', was: 77, seed: 4242 } }));
    assert.match(beside, /data-demo-restore="beside"/);
    assert.match(beside, /data-war-seed="4242" data-war-was="77">This is a different war\. The one you were playing is still saved; starting here deletes it\.</);
    assert.doesNotMatch(beside, /earlier version/);
    for (const r of ['none', 'resume', undefined]) assert.equal(String(demoRestoreNote({ save: { restore: r } })), '');
    setLang('ja');
    assert.match(String(demoRestoreNote({ war: true, save: { restore: 'beside', was: 77, seed: 4242 } })), />別の戦争です。遊んでいた戦争はまだ残っていますが、ここで始めると消えます。</);
    assert.match(String(demoCryptoNotice('NoEd25519')), /Chrome または Edge 137 以降、Firefox 129 以降、Safari 17 以降で開いてください。/);
  } finally { setLang('ja'); }
  const mine = Object.keys(EN).filter(k => /体験版|最初から|このブラウザ|保存されていた/.test(k) && /保存|最初から|署名|https/.test(k));
  assert.ok(mine.length >= 9, `EN for the new strings (${mine.length})`);
  for (const k of mine) assert.doesNotMatch(EN[k], /season/i, k);
  // (the version numbers are the repository's own statement of WebCrypto Ed25519 support: session.mjs preflight)
  assert.match(web('session.mjs'), /\(Chrome\/Edge 137\+, Firefox 129\+, Safari 17\+\)/);
});

// ------------------------------------------------------------------ (war-save-split, owner Q-VSW6-3 (b)) one save per mode
test('war-save-split: slotKey / worldOf / readSave and the recorder under a slot\'s key — the war\'s save never touches the classic world\'s', async () => {
  assert.equal(slotKey('classic'), SAVE_KEY);
  assert.equal(slotKey('war'), WAR_SAVE_KEY);
  assert.notEqual(WAR_SAVE_KEY, SAVE_KEY);
  for (const k of [WAR_SAVE_KEY, SLOT_KEY, PAGE_STASH + 'war', PAGE_STASH + 'classic']) assert.equal(k.startsWith('ps-') || k.startsWith('wylls-home:'), false, `${k} is no page key`);
  const ls = memStorage(), classic = JSON.stringify({ v: SAVE_V, world: 'abc', w: 10, events: [] });
  ls.setItem(SAVE_KEY, classic);
  assert.equal(worldOf(ls), 'abc');
  assert.equal(worldOf(ls, WAR_SAVE_KEY), null);
  assert.equal(worldOf(null), null);
  assert.deepEqual(readSave(ls, 'abc:war:s1', WAR_SAVE_KEY), { status: 'none' }, 'the war reads its own key');
  const { c } = handClock();
  const rec = createRecorder({ storage: ls, worldId: 'abc:war:s1', clock: c, key: WAR_SAVE_KEY });
  assert.equal(rec.write(), true);
  assert.equal(ls.getItem(SAVE_KEY), classic, 'the classic save is untouched by the war\'s recorder');
  assert.equal(readSave(ls, 'abc:war:s1', WAR_SAVE_KEY).status, 'resume');
  assert.equal(readSave(ls, 'abc:war:s2', WAR_SAVE_KEY).status, 'old');
  rec.clear();
  assert.equal(ls.getItem(WAR_SAVE_KEY), null);
  assert.equal(ls.getItem(SAVE_KEY), classic, 'Start over in the war leaves the classic save');
});

test('war-save-split: openSlot — the live page keys go to their slot\'s stash and this slot\'s come back; no save, no stash; no room for the stash gives that save up; adoptLegacy sorts the one old save once', () => {
  /** (Object.keys(storage) = its items, as a browser's localStorage) */
  const store = (items, quota = Infinity) => {
    const s = {};
    Object.defineProperties(s, {
      getItem: { value: k => (Object.hasOwn(s, k) ? s[k] : null) },
      setItem: { value: (k, v) => { const size = Object.entries(s).reduce((n, [a, b]) => n + (a === k ? 0 : a.length + b.length), 0) + k.length + String(v).length; if (size > quota) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; } s[k] = String(v); } },
      removeItem: { value: k => { delete s[k]; } },
    });
    for (const [k, v] of Object.entries(items)) s.setItem(k, v);
    return s;
  };
  const isPage = k => k.startsWith('ps-') && k !== 'ps-lang';
  const save = world => JSON.stringify({ v: SAVE_V, world, w: 1, events: [] });
  assert.equal(openSlot(null, 'war', isPage), 'unavailable');
  // a first visit: nothing to move
  const a = store({ 'ps-lang': 'ja' });
  assert.equal(openSlot(a, 'war', isPage), 'same');
  assert.deepEqual({ ...a }, { 'ps-lang': 'ja', [SLOT_KEY]: 'war' });
  // the war is live with a save; the classic slot opens
  const b = store({ 'ps-lang': 'ja', 'ps-wallet': 'W', other: 'x', [WAR_SAVE_KEY]: save('id:war:s3'), [SLOT_KEY]: 'war', [PAGE_STASH + 'classic']: JSON.stringify({ 'ps-wallet': 'C', 'ps-lang': 'en', other: 'no', 'ps-n': 5 }) });
  assert.equal(openSlot(b, 'classic', isPage), 'swapped');
  assert.equal(b['ps-wallet'], 'C');
  assert.equal(b['ps-lang'], 'ja', 'a stash never brings back what is no page key');
  assert.equal(b.other, 'x');
  assert.equal(b['ps-n'], undefined, 'nor a value that is no text');
  assert.equal(b[PAGE_STASH + 'classic'], undefined);
  assert.deepEqual(JSON.parse(b[PAGE_STASH + 'war']), { 'ps-wallet': 'W' });
  assert.equal(openSlot(b, 'classic', isPage), 'same');
  // the live slot has no save (Start over, a game never joined): its page keys are dropped, no stash
  const c = store({ 'ps-wallet': 'C', [SLOT_KEY]: 'classic', [PAGE_STASH + 'classic']: '{"ps-wallet":"stale"}' });
  assert.equal(openSlot(c, 'war', isPage), 'swapped');
  assert.deepEqual({ ...c }, { [SLOT_KEY]: 'war' });
  // no room for the stash: the other game could not be played on — its save goes rather than resume with a stranger's keys
  const text = save('id:war:s3'), d = store({ 'ps-wallet': 'W'.repeat(40), [WAR_SAVE_KEY]: text, [SLOT_KEY]: 'war' });
  const tight = store({ ...d }, Object.entries(d).reduce((n, [k, v]) => n + k.length + v.length, 0) + 20);
  assert.equal(openSlot(tight, 'classic', isPage), 'lost');
  assert.equal(tight[WAR_SAVE_KEY], undefined);
  assert.equal(tight[PAGE_STASH + 'war'], undefined);
  assert.equal(tight[SLOT_KEY], 'classic');
  // adoptLegacy: once; this build's save by its world id, any other to the slot being opened
  const e = store({ [SAVE_KEY]: save('id:water-off:war:{"turns":3}:s12') });
  assert.equal(adoptLegacy(e, 'classic', 'id'), 'war');
  assert.deepEqual(Object.keys(e).sort(), [WAR_SAVE_KEY, SLOT_KEY].sort());
  const f = store({ [SAVE_KEY]: save('id:mapchanges0') });
  assert.equal(adoptLegacy(f, 'war', 'id'), 'classic');
  assert.equal(worldOf(f), 'id:mapchanges0');
  assert.equal(adoptLegacy(store({ [SAVE_KEY]: save('id') }), 'war', 'id'), 'classic');
  assert.equal(adoptLegacy(store({}), 'war', 'id'), null);
  for (const dead of [save('older'), save('older:war:s3'), save('idx'), '{']) {
    const w = store({ [SAVE_KEY]: dead });
    assert.equal(adoptLegacy(w, 'war', 'id'), 'war', `${dead.slice(0, 40)}: no mode can continue it — the war page that is opened says so`);
    assert.equal(w[WAR_SAVE_KEY], dead);
    assert.equal(w[SAVE_KEY], undefined);
    const c = store({ [SAVE_KEY]: dead });
    assert.equal(adoptLegacy(c, 'classic', 'id'), 'classic');
    assert.equal(c[SAVE_KEY], dead);
  }
  const g = store({ [SAVE_KEY]: save('id:war:s1'), [SLOT_KEY]: 'classic' });
  assert.equal(adoptLegacy(g, 'war', 'id'), 'classic', 'with the slot noted, nothing is sorted again');
  assert.equal(worldOf(g), 'id:war:s1');
  assert.equal(adoptLegacy(null, 'war', 'id'), null);
});

// (live-playtest-1215, owner Q-LPT-6 (a)) In a war a PRESSED "Play again" / "Start over" plays a new war: boot.mjs puts a new
// seed (warmode.mjs newSeed → rematchUrl ?seed=N) in the address only after the confirm, and only for a pressed control that is
// not the result screen's "Same war again" / "New war" (they set their own seed); a start-over of the page's own (a save that
// cannot be replayed: startOver(note)) keeps the seed; the result HUD no longer pins the saved seed on those presses.
test('Q-LPT-6: Play again / Start over in a war draws a new seed after the confirm; Same war / New war and the page\'s own start-over do not', () => {
  const boot = src('../demo/src/boot.mjs'), hud = src('../demo/src/warresult-hud.mjs');
  assert.match(boot, /import \{ pageMode, parseSeed, newSeed, rematchUrl \} from '\.\/warmode\.mjs';/);
  const so = boot.slice(boot.indexOf('function startOver(note = null) {'));
  assert.match(so, /^function startOver\(note = null\) \{\n(?:  \/\/[^\n]*\n)+  if \(WAR && resetBy && !resetBy\.dataset\?\.warNew && !resetBy\.dataset\?\.warSame\) \{\n    try \{ globalThis\.history\.replaceState\(globalThis\.history\.state, '', rematchUrl\(globalThis\.location\.href, newSeed\(\), \{ defaultMode: DEMO\.defaultMode \?\? 'war' \}\)\); \}/);
  // resetBy is set around the confirm only: a cancelled "Start over" changes nothing
  assert.match(boot, /  resetBy = b;\n  if \(b\.getAttribute\('data-demo-reset'\) === 'now' \|\| globalThis\.confirm\(b\.getAttribute\('data-confirm'\) \|\| 'Start over\?'\)\) startOver\(\);\n  resetBy = null;\n/);
  assert.doesNotMatch(hud, /mode\(\)\.seedFrom !== 'save'/);
});
