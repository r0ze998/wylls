// WAR RESULT NUMBER, CHALLENGE SEED, RESULT CARD, MEASUREMENT (solo MVP PR 6, owner r0ze 2026-12-12 18:03 JST,
// wylls-solo-mvp-handoff.md §0-2, §3 "PR 6" and §4). Keyless: the sample world is made with the keyless viewer and signs
// nothing; the player joins through the world's own test instruction.
//   - the result's number (demo/src/warhash.mjs): canonical JSON (fixed key order, bigint "123n"), SHA-256 over
//     {v, world, seed, player, posted, inputs (the save's events as saved), end {bell, winners, paths, ranks}}; War # =
//     first 6 hex mod 10000. THE SAME INPUTS AND SEED GIVE THE SAME HASH: a second world fed the same inputs, and a save's
//     replay; another seed or another input gives another; a fixed record's hash is pinned (the browser check compares
//     the page's own hash with this file's recompute of the page's record);
//   - the mode and the seed (demo/src/warmode.mjs): the build's default, ?war=1, ?classic=1, ?seed=N, ?war-seed=N (alias),
//     the saved war's seed, the challenge link, the rematch address;
//   - the result card (demo/src/sharecard.mjs): the handoff's seven lines word for word (EN) and the Japanese card, plain
//     text that pastes cleanly (no emoji, no tab, no trailing space, short lines), the pact counts, the rank;
//   - the measurement (demo/src/track.mjs): the eight events with exactly their attributes, the visitor id in
//     sessionStorage, the console only with ?debug=track, and no request at all (no fetch / sendBeacon / XHR / Image in it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { webcrypto } from 'node:crypto';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import { createClock, createRecorder, readSave, replay } from '../demo/src/save.mjs';
import * as WH from '../demo/src/warhash.mjs';
import * as WM from '../demo/src/warmode.mjs';
import * as SC from '../demo/src/sharecard.mjs';
import * as TR from '../demo/src/track.mjs';

const TURN = 12;
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
const hand = () => { let t = 0; const c = createClock(() => t); return { c, move: ms => { t += ms; } }; };
const make = async (c, seed) => createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
  turn: TURN, delay: 3, landMs: 400, wall: c.wall, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true, war: true, camps: false, travelers: false, seed, pacts: attachPacts });

/** A whole war with a recorder (as boot.mjs keeps the save): join, two pact orders, to the end. → `{rec, live, events, world}`. */
async function play({ seed = 1, phrase = 3 } = {}) {
  const ls = mem(), A = hand(), live = await make(A.c, seed), world = `test:war:s${seed}`;
  const rec = createRecorder({ storage: ls, worldId: world, clock: A.c });
  A.move(700); rec.seen(live); A.move(4_000);
  assert.ok(live.testPlay.join(2, null).ok);
  const send = body => rec.post('POST', '/gw/f/sample/pact', JSON.stringify(body), () => live.relay('POST', '/gw/f/sample/pact', body));
  A.move(12 * TURN * 1000);
  assert.ok((await send({ op: 'offer', to: 4, kind: 'ally', share_pct: 35 })).body.ok);
  assert.ok((await send({ op: 'say', to: 4, phrase })).body.ok);
  for (let k = 0; k < 90 && !live.goal().result; k++) { A.move(TURN * 1000); live.summary(); }
  assert.ok(live.goal().result, 'the match is over');
  rec.write();
  return { rec, live, ls, world, events: structuredClone(rec.events) };
}
const hashOf = async ({ world, seed, live, events }) => {
  const g = live.goal();
  return WH.warHash(WH.warRecord({ world, seed, player: g.player, posted: g.posted, inputs: events, result: g.result }));
};

// ------------------------------------------------------------------ canonical + hash (pure)
test('canonical: keys in a fixed order whatever order they were written in, bigint as "123n", bytes as a list, undefined fields left out, NaN refused', () => {
  assert.equal(WH.canonical({ b: 1, a: [3, { d: 2n, c: 'x' }], z: undefined }), '{"a":[3,{"c":"x","d":"2n"}],"b":1}');
  assert.equal(WH.canonical({ a: 1, b: 2 }), WH.canonical({ b: 2, a: 1 }));
  assert.equal(WH.canonical(new Uint8Array([1, 255])), '[1,255]');
  assert.equal(WH.canonical([undefined, null, true]), '[null,null,true]');
  assert.equal(WH.canonical('日本'), '"日本"');
  assert.throws(() => WH.canonical({ x: NaN }), /no JSON number/);
  assert.throws(() => WH.canonical({ x: Infinity }), /no JSON number/);
});

test('the record: {v:1, world, seed, player, posted, inputs as saved, end {bell, winners, paths, ranks}}; no result → refused; a pinned vector (Node = WebCrypto); War # = first 6 hex mod 10000', async () => {
  const inputs = [{ w: 700, k: 'seen' }, { w: 148700, k: 'post', m: 'POST', p: '/gw/f/sample/pact', b: '{"op":"offer","to":4,"kind":"ally"}', r: '0a1b2c3d' }];
  const rec = WH.warRecord({ world: 'abc:war:s42', seed: 42, player: 2, posted: 44, inputs, result: { state: 'lost', bell: 110, nations: [4], paths: [{ path: 'science', nations: [4] }], judgedBell: 110, judgedAt: 9 } });
  assert.deepEqual(Object.keys(rec), ['v', 'world', 'seed', 'player', 'posted', 'inputs', 'end']);
  assert.equal(rec.inputs, inputs, 'the inputs exactly as saved (not re-shaped)');
  assert.deepEqual(rec.end, { bell: 110, winners: [4], paths: [{ path: 'science', nations: [4] }], ranks: null });
  const t = WH.warRecord({ world: 'w', seed: 1, player: 0, posted: 1, inputs: [], result: { bell: 76, nations: [0], paths: [], timeout: true, ranks: [{ nation: 0, rank: 1, frac: 0.5 }, { nation: 1, rank: 2 }] } });
  assert.deepEqual(t.end.ranks, [{ nation: 0, rank: 1 }, { nation: 1, rank: 2 }]);
  assert.throws(() => WH.warRecord({ world: 'w', seed: 1, player: 0, posted: 1, inputs: [], result: null }), /no result/);
  const h = await WH.warHash(rec);
  assert.match(h, /^[0-9a-f]{64}$/);
  // (the pinned vector: this exact record's SHA-256 — any change of the canonical form or the record breaks Phase 1's key;
  //  cross-checked when written with `shasum -a 256` over the canonical text)
  assert.equal(h, PINNED);
  assert.equal(await WH.warHash(rec, webcrypto.subtle), h, 'node:crypto webcrypto = globalThis.crypto.subtle');
  assert.equal(WH.warNumber(h), parseInt(h.slice(0, 6), 16) % 10000);
  assert.equal(WH.warNumber('ffffff' + '0'.repeat(58)), 0xffffff % 10000);
  // (another seed, another input: another hash)
  assert.notEqual(await WH.warHash({ ...rec, seed: 43 }), h);
  assert.notEqual(await WH.warHash({ ...rec, inputs: [inputs[0]] }), h);
});
const PINNED = 'ca05eb1a4ea32f2097ab4916a43b242fff1a575f856dd9e40b8736b6797e056d';

test('the warhash module is not save.mjs digest() (FNV) and sends nothing', async () => {
  const src = await readFile(new URL('../demo/src/warhash.mjs', import.meta.url), 'utf8');
  assert.match(src, /subtle\.digest\('SHA-256'/);
  assert.doesNotMatch(src, /import[^\n]*save\.mjs/);
  assert.doesNotMatch(src, /\bfetch\(|sendBeacon|XMLHttpRequest|WebSocket/);
});

// ------------------------------------------------------------------ the same inputs + seed → the same hash (worlds)
test('THE SAME INPUTS AND SEED → THE SAME HASH: a second world fed the same inputs; a save\'s replay; another seed or another input → another hash', async () => {
  const a = await play({ seed: 7 });
  const ha = await hashOf({ ...a, seed: 7 });
  const b = await play({ seed: 7 });
  assert.deepEqual(b.events, a.events, 'the same inputs at the same clock readings');
  assert.equal(await hashOf({ ...b, seed: 7 }), ha, 'a second world: the same hash');
  // a save's replay (as boot.mjs does at load): the world made again from the save gives the same end, so the same hash
  const found = readSave(a.ls, a.world);
  assert.equal(found.status, 'resume');
  const B = hand(), two = await make(B.c, 7), ev = found.save.events, seen = ev.findIndex(e => e.k === 'seen');
  await replay(two, { ...found.save, events: ev.slice(0, seen + 1), w: ev[seen].w + 4_000 }, B.c);
  assert.ok(two.testPlay.join(2, null).ok);
  await replay(two, { ...found.save, events: ev.slice(seen + 1) }, B.c);
  two.summary();
  assert.deepEqual(two.goal().result.nations, a.live.goal().result.nations);
  assert.equal(await hashOf({ world: a.world, seed: 7, live: two, events: found.save.events }), ha, 'the replayed save: the same hash');
  const c = await play({ seed: 8 });
  assert.notEqual(await hashOf({ ...c, seed: 8 }), ha, 'another seed');
  const d = await play({ seed: 7, phrase: 4 });
  assert.notEqual(await hashOf({ ...d, seed: 7 }), ha, 'another input');
});

// ------------------------------------------------------------------ the mode and the seed
test('pageMode: the build default (war), ?classic=1, ?war=1, ?seed=N (a war, a challenge), ?war-seed=N (alias), the saved war\'s seed, else seed 1', () => {
  const base = 'b0';
  assert.deepEqual(WM.pageMode('', { base }), { war: true, mode: 'war', seed: 1, seedFrom: 'default', challenge: false });
  assert.deepEqual(WM.pageMode('?classic=1', { base }), { war: false, mode: 'classic', seed: null, seedFrom: null, challenge: false });
  assert.equal(WM.pageMode('', { defaultMode: 'classic', base }).war, false, 'the switch: a classic default');
  assert.equal(WM.pageMode('?war=1', { defaultMode: 'classic', base }).war, true);
  assert.equal(WM.pageMode('?war=1&classic=1', { base }).war, true, '?war=1 wins');
  assert.deepEqual(WM.pageMode('?seed=2841', { defaultMode: 'classic', base }), { war: true, mode: 'war', seed: 2841, seedFrom: 'seed', challenge: true });
  assert.equal(WM.pageMode('?seed=5&classic=1', { base }).war, false, '?classic=1 over a bare seed');
  assert.deepEqual(WM.pageMode('?war=1&war-seed=12', { base }), { war: true, mode: 'war', seed: 12, seedFrom: 'war-seed', challenge: true });
  assert.equal(WM.pageMode('?seed=3&war-seed=12', { base }).seed, 3, '?seed= first');
  assert.deepEqual(WM.pageMode('', { base, saved: 'b0:war:s777' }), { war: true, mode: 'war', seed: 777, seedFrom: 'save', challenge: false });
  assert.equal(WM.pageMode('', { base, saved: 'b0:war:{"matchBells":30}:s9' }).seed, 9);
  assert.equal(WM.pageMode('', { base, saved: 'OTHERBUILD:war:s777' }).seed, 1, 'another build\'s save names no seed');
  assert.equal(WM.pageMode('', { base, saved: 'b0' }).seed, 1, 'a classic save names no seed');
  assert.equal(WM.pageMode('?seed=12', { base, saved: 'b0:war:s777' }).seed, 12, 'the address over the save');
  for (const bad of ['0', '-1', '01', '1.5', 'x', '4294967296', '99999999999', '']) assert.equal(WM.parseSeed(bad), null, bad);
  assert.equal(WM.parseSeed('4294967295'), 4294967295);
});

test('newSeed: 1 … 999,999 from a u32 source (crypto.getRandomValues by default); the challenge link and the rematch address', () => {
  assert.equal(WM.newSeed(() => 0), 1);
  assert.equal(WM.newSeed(() => 999_998), 999_999);
  assert.equal(WM.newSeed(() => 999_999), 1);
  assert.equal(WM.newSeed(() => 0xffffffff), (0xffffffff % 999_999) + 1);
  for (let k = 0; k < 50; k++) { const s = WM.newSeed(); assert.ok(Number.isInteger(s) && s >= 1 && s <= 999_999); }
  assert.equal(WM.warUrl('https://r0ze998.github.io/wylls/frontier/index.html?lang=ja&tiles=off&war-rules=%7B%7D#x', 2841), 'https://r0ze998.github.io/wylls/?war=1&seed=2841');
  assert.equal(WM.warUrl('http://127.0.0.1:41690/frontier/', 5, { lang: 'ja' }), 'http://127.0.0.1:41690/?war=1&seed=5&lang=ja');
  assert.equal(WM.rematchUrl('https://x.io/wylls/frontier/index.html?lang=en&war-seed=4', 9), 'https://x.io/wylls/frontier/index.html?lang=en&seed=9');
  assert.equal(WM.rematchUrl('https://x.io/frontier/index.html?war=1&seed=4', 4, { defaultMode: 'classic' }), 'https://x.io/frontier/index.html?war=1&seed=4');
  assert.equal(WM.rematchUrl('https://x.io/frontier/index.html', 4, { defaultMode: 'classic' }), 'https://x.io/frontier/index.html?seed=4&war=1');
});

test('boot.mjs: the mode from warmode.mjs (the build\'s DEMO.defaultMode), the seed in the save\'s world id and in the world options; build.mjs --default-mode war by default', async () => {
  const boot = await readFile(new URL('../demo/src/boot.mjs', import.meta.url), 'utf8');
  assert.match(boot, /pageMode\(page\.searchParams, \{ defaultMode: DEMO\.defaultMode \?\? 'war', saved: SAVED_WORLD, base: WORLD_ID \}\)/);
  assert.match(boot, /\(WAR \? `:s\$\{MODE\.seed\}` : ''\)/);
  assert.match(boot, /seed: MODE\.seed \}/);
  assert.match(boot, /inputs: \(\) => structuredClone\(SAVER\.events\)/);
  const build = await readFile(new URL('../demo/build.mjs', import.meta.url), 'utf8');
  assert.match(build, /'default-mode': \{ type: 'string', default: 'war' \}/);
  assert.match(build, /defaultMode: opt\['default-mode'\]/);
  const app = await readFile(new URL('../demo/src/page-app.mjs', import.meta.url), 'utf8');
  assert.match(app, /const WAR_PAGE = globalThis\.__wyllsDemo\?\.war === true;/);
  assert.doesNotMatch(app, /get\('war'\) === '1'/, 'the page asks the world, not its address');
});

// ------------------------------------------------------------------ the result card
const M = (o = {}) => SC.cardModel({ l: 'en', no: 2841, turns: 75, turnSecs: 12, nation: 'Cinder', rank: 2, best: 'Science 2/3', stats: { pacts: 3, kept: 2, betrayed: 1 },
  ally: { name: 'Dunmar', guess: 'The Mediator', truth: 'The Opportunist' }, score: { correct: 4, of: 5 }, link: 'https://r0ze998.github.io/wylls/?war=1&seed=2841', ...o });
test('the text card: the handoff\'s seven lines word for word; the Japanese card; no ally / no guess lines', () => {
  assert.equal(SC.cardText(M()), [
    'Wylls — War #2841 · 15:00',
    'I ruled Cinder · 2nd · Science 2/3',
    'Pacts 3 · kept 2 · betrayed 1',
    'My ally Dunmar — I guessed: The Mediator',
    'Dunmar was The Opportunist.',
    'Read the rulers: 4/5',
    'Play the same war → https://r0ze998.github.io/wylls/?war=1&seed=2841',
  ].join('\n'));
  assert.equal(SC.cardText(M({ l: 'ja', nation: 'シンダー', best: '科学 2/3', ally: { name: 'ダンマー', guess: '調停者', truth: '日和見' } })), [
    'Wylls — 戦争 #2841 · 15:00',
    'シンダーを率いた · 2位 · 科学 2/3',
    '協定 3 · 守った 2 · 裏切った 1',
    '同盟相手 ダンマー — 私の推理：調停者',
    'ダンマーの正体は日和見でした。',
    '君主の見破り：4/5',
    '同じ戦争に挑む → https://r0ze998.github.io/wylls/?war=1&seed=2841',
  ].join('\n'));
  assert.match(SC.cardText(M({ ally: null })), /\nNo ally — I stood alone\.\nRead the rulers: 4\/5\n/);
  assert.match(SC.cardText(M({ ally: { name: 'Dunmar', guess: null, truth: 'The Avenger' } })), /\nMy ally Dunmar — I made no guess\nDunmar was The Avenger\.\n/);
  assert.match(SC.cardText(M({ turns: 41, rank: 1, best: '' })), /^Wylls — War #2841 · 8:12\nI ruled Cinder · 1st\n/);
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22].map(r => SC.cardText(M({ rank: r })).split('\n')[1].split(' · ')[1]), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
});

test('the text pastes cleanly: plain text — no emoji, no tab, no markup, no trailing space, every line but the link ≤ 60 characters (EN and JA)', () => {
  for (const l of ['en', 'ja']) {
    const text = SC.cardText(M({ l, nation: 'Fjordal', ally: { name: 'Borealis', guess: l === 'en' ? 'The Backstabber' : '裏切り者', truth: l === 'en' ? 'The Oathkeeper' : '誓約者' } }));
    assert.doesNotMatch(text, /\p{Extended_Pictographic}/u, `${l}: no emoji`);
    assert.doesNotMatch(text, /[\t<>*_`]/, `${l}: no tab, no markup characters`);
    for (const line of text.split('\n')) {
      assert.equal(line, line.trim(), `${l}: no edge space`);
      if (!/https?:/.test(line)) assert.ok([...line].length <= 60, `${l}: "${line}" ≤ 60`);
    }
    assert.equal(text.split('\n').length, 7);
  }
});

test('pactStats: pacts the player made (alliances + truces), kept = not broken by the player, betrayed by / on the player, every betrayal; rankOf', () => {
  const log = [
    { kind: 'pact', bell: 60, a: 2, b: 4, pact: 1 }, { kind: 'truce', bell: 61, a: 3, b: 2, pact: 2 }, { kind: 'pact', bell: 62, a: 0, b: 1, pact: 3 },
    { kind: 'betray', bell: 80, a: 2, b: 4, pact: 1 }, { kind: 'pact', bell: 70, a: 2, b: 5, pact: 4 }, { kind: 'betray', bell: 90, a: 5, b: 2, pact: 4 },
    { kind: 'betray', bell: 91, a: 0, b: 1, pact: 3 }, { kind: 'offer', bell: 59, a: 2, b: 4 }];
  assert.deepEqual(SC.pactStats(log, 2), { pacts: 3, truces: 1, kept: 2, betrayed: 1, wasBetrayed: 1, betrayals: 3 });
  assert.deepEqual(SC.pactStats([], 2), { pacts: 0, truces: 0, kept: 0, betrayed: 0, wasBetrayed: 0, betrayals: 0 });
  const rows = [{ nation: 4, won: true, best: { frac: 1 } }, { nation: 1, won: false, best: { frac: 0.6 } }, { nation: 2, won: false, best: { frac: 0.6 } }, { nation: 0, won: false, best: { frac: 0.3 } }];
  assert.equal(SC.rankOf(rows, 4, { nations: [4] }), 1);
  assert.equal(SC.rankOf(rows, 2, { nations: [4] }), 2, 'equal progress shares a place');
  assert.equal(SC.rankOf(rows, 0, { nations: [4] }), 4);
  assert.equal(SC.rankOf(rows, 0, { nations: [], ranks: [{ nation: 0, rank: 3 }] }), 3, 'the world\'s time-up rank');
});

test('drawCard paints the 1200×630 picture: the title, the place, the pacts, the score, the ally, the mini timeline, the link (a recording context)', () => {
  const calls = [];
  const ctx = new Proxy({ measureText: s => ({ width: String(s).length * 10 }) }, {
    get: (o, k) => (k in o ? o[k] : (...a) => calls.push([k, ...a])),
    set: (o, k, v) => { calls.push([`=${String(k)}`, v]); return true; },
  });
  SC.drawCard(ctx, M({ events: [{ T: 10, kind: 'pact', mine: true }, { T: 50, kind: 'betray', mine: false }], matchBells: 75 }), { flag: { fake: 1 } });
  const texts = calls.filter(c => c[0] === 'fillText').map(c => c[1]);
  assert.deepEqual(texts.slice(0, 6), ['Wylls — War #2841 · 15:00', 'I ruled Cinder · 2nd · Science 2/3', 'Pacts 3 · kept 2 · betrayed 1', 'Read the rulers 4/5', 'My ally Dunmar — I guessed: The Mediator', 'Dunmar was The Opportunist.']);
  assert.ok(texts.includes('Play the same war: https://r0ze998.github.io/wylls/?war=1&seed=2841'));
  assert.ok(calls.some(c => c[0] === 'drawImage'), 'the flag');
  assert.ok(calls.some(c => c[0] === 'fillRect' && c[1] > 80 && c[3] === 12), 'a betrayal mark on the line');
  assert.equal(SC.CARD_W, 1200); assert.equal(SC.CARD_H, 630);
  assert.match(SC.svgForImage('<svg width="2"></svg>'), /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="2">/);
  assert.equal(SC.cardFileName({ no: 7 }), 'wylls-war-7.png');
});

// ------------------------------------------------------------------ the measurement
test('track: the eight events with exactly the handoff\'s attributes (missing → null, extra dropped), an unknown event refused; the visitor id in sessionStorage', () => {
  assert.deepEqual(Object.keys(TR.EVENTS), ['visit', 'war_start', 'war_end', 'war_abandon', 'betrayal', 'win_threat', 'rematch', 'share']);
  assert.deepEqual([...TR.EVENTS.war_end], ['result', 'path', 'rank', 'turns', 'secs', 'betrayals', 'player_betrayed', 'player_was_betrayed', 'pin_score']);
  const s = mem(), logged = [];
  let k = 0;
  const t = TR.createTracker({ session: s, search: '?debug=track', console: { log: (...a) => logged.push(a) }, rand: () => ++k * 0x01010101 });
  assert.match(t.visitor, /^[0-9a-f]{16}$/);
  assert.equal(s.getItem(TR.KEYS.visitor), t.visitor);
  assert.equal(TR.createTracker({ session: s, search: '' }).visitor, t.visitor, 'the same tab: the same id');
  const e = t.track('war_start', { seed: 5, nation: 2, challenge: true, extra: 'no' });
  assert.deepEqual(e.props, { seed: 5, nation: 2, challenge: true, nth: null });
  assert.equal(t.track('purchase', {}), null);
  assert.equal(logged.length, 1);
  assert.deepEqual(logged[0], ['[track]', 'war_start', JSON.stringify({ seed: 5, nation: 2, challenge: true, nth: null })]);
  assert.ok(t.visit({ ref: 'reddit.com', lang: 'en', phone: false }));
  assert.equal(t.visit({ ref: '', lang: 'en', phone: false }), null, 'visit once per visitor');
  assert.equal(t.startWar(), 1); assert.equal(t.startWar(), 2);
  t.markRematch(); assert.equal(t.takeRematch(), true); assert.equal(t.takeRematch(), false);
  const quiet = [], q = TR.createTracker({ session: mem(), search: '?lang=en', console: { log: (...a) => quiet.push(a) } });
  q.track('share', { kind: 'copy' });
  assert.equal(quiet.length, 0, 'no ?debug=track: nothing on the console');
  assert.equal(q.events.length, 1, 'kept in the page\'s own list');
  assert.ok(TR.createTracker({ session: mem(), search: '?debug=foo,track' }).debug);
  assert.equal(TR.refOf('https://www.reddit.com/r/WebGames/comments/x?y=1', 'https://r0ze998.github.io/wylls/'), 'www.reddit.com');
  assert.equal(TR.refOf('https://r0ze998.github.io/wylls/', 'https://r0ze998.github.io/wylls/frontier/'), '', 'this site');
  assert.equal(TR.refOf('', 'https://a/'), '');
});

test('track.mjs makes NO request of any kind (the destination is r0ze\'s decision, Q-SW6-1)', async () => {
  const src = await readFile(new URL('../demo/src/track.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src.replace(/^\s*\/\/.*$/gm, ''), /\bfetch\b|sendBeacon|XMLHttpRequest|WebSocket|new Image|\.src\s*=|navigator\./);
  const hud = await readFile(new URL('../demo/src/warresult-hud.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(hud, /\bfetch\(|sendBeacon|XMLHttpRequest/);
});

test('no crypto words on a player surface: the card and the result screen say "War #N", never hash / chain / token / wallet', async () => {
  const words = /\b(hash|chain|token|wallet|crypto|blockchain|sha)\b/i;
  for (const l of ['en', 'ja']) assert.doesNotMatch(SC.cardText(M({ l })), words);
  const { SHARE_TEXT } = await import('../demo/src/warresult-hud.mjs');
  for (const l of ['en', 'ja']) for (const v of Object.values(SHARE_TEXT[l])) assert.doesNotMatch(typeof v === 'function' ? v(2841) : v, words);
  for (const l of ['en', 'ja']) for (const v of Object.values(SC.CARD_TEXT[l])) if (typeof v === 'string') assert.doesNotMatch(v, words);
});
