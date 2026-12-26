// Item ㉓ (r0ze 2026-11-30 09:44–09:51): the walletless demo's background music. web/frontier/fx/music.mjs (the player:
// lazy, streamed, crossfaded, gain from the manifest) and demo/src/bgmhud.mjs (which bed the game is in), with the pack
// web/frontier/bgm/ (MANIFEST.json + one state-named file per bed). Fakes only: no browser, no audio device, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { createMusic, gainFor, tracksOf, BANDS, STATE_BAND, FADE_MS, BGM_KEY } from '../../permutation-server/web/frontier/fx/music.mjs';
// (audio.mjs is read as text, not imported: its rand.mjs comment names a key-API-like call, which puts a test that imports
//  it on the key-scan's list — scripts/ci/scan-node-key-tests.mjs — and out of the key-free run)
const MUTE_KEY = 'ps-ffx:v1';
import { bedFor, stingFor, combatTracker, WAR_HOLD_MS, LIST_LAG_TURNS, WIRED, UNWIRED } from '../demo/src/bgmhud.mjs';
import { ownClashesFrom } from '../../permutation-server/web/frontier/hud/feed.mjs';

const PACK = new URL('../../permutation-server/web/frontier/bgm/', import.meta.url);
const MANIFEST = JSON.parse(readFileSync(new URL('MANIFEST.json', PACK), 'utf8'));
const memStorage = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), map: m }; };
const tick = () => new Promise(r => setImmediate(r));

/** A hand-moved clock with setInterval / clearInterval, and fake <audio> elements that record what they were asked. */
// `perElement`: Chromium's --autoplay-policy=user-gesture-required as verify-bgm measured it (and iOS Safari's rule as
// howler.js describes it): an element plays only once a play() or load() ran on it inside a gesture (`h.gesture(fn)`).
// `refuse`: every play() is refused with that error name.
function harness({ manifest = MANIFEST, storage = memStorage(), perElement = false, refuse = null } = {}) {
  let t = 0, nextId = 1;
  const intervals = new Map();
  const timers = { setInterval: (fn, ms) => { const id = nextId++; intervals.set(id, { fn, ms, at: t + ms }); return id; }, clearInterval: id => intervals.delete(id) };
  const advance = async ms => {
    const end = t + ms;
    for (;;) {
      const due = [...intervals.entries()].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      t = due[1].at; due[1].at += due[1].ms; due[1].fn();
    }
    t = end;
    await tick();
  };
  const fetched = [], elements = [], plays = [];
  let inGesture = false;
  const gesture = fn => { inGesture = true; try { return fn(); } finally { inGesture = false; } };
  const fetch = async url => { fetched.push(url); return { ok: true, json: async () => manifest }; };
  const makeAudio = () => {
    const on = {};
    const el = { preload: 'auto', loop: false, volume: 1, paused: true, src: '', played: 0, unlocked: false, addEventListener: (k, fn) => { (on[k] ??= []).push(fn); },
      play() {
        if (inGesture) this.unlocked = true;
        const name = refuse ?? (perElement && !this.unlocked ? 'NotAllowedError' : null);
        plays.push({ src: this.src, ok: !name });
        if (name) return Promise.reject(Object.assign(new Error(name), { name }));
        this.paused = false; this.played++; return Promise.resolve();
      },
      pause() { this.paused = true; }, removeAttribute(k) { if (k === 'src') this.src = ''; }, load() { if (inGesture) this.unlocked = true; },
      fire(k) { for (const fn of on[k] ?? []) fn(); } };
    elements.push(el);
    return el;
  };
  const music = createMusic({ base: 'https://r0ze998.github.io/wylls/frontier/bgm/', storage, fetch, makeAudio, AC: null, now: () => t, timers });
  return { music, fetched, elements, plays, advance, storage, gesture, get now() { return t; } };
}

test('gain: the manifest\'s measured I brought to Zhao 2023 bands (explore -35, combat -29, stingers -23 LUFS), never boosted', () => {
  assert.deepEqual(BANDS, { explore: -35, combat: -29, sting: -23 });
  const rows = new Map(MANIFEST.tracks.map(t => [t.state, t]));
  // every state in the pack has a band
  for (const t of MANIFEST.tracks) assert.ok(STATE_BAND[t.state], `${t.state} has a band`);
  const db = s => 20 * Math.log10(gainFor(rows.get(s)));
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  assert.ok(near(db('map_peace') + rows.get('map_peace').I_lufs_enc, -35), 'map_peace → -35 LUFS');
  assert.ok(near(db('title_menu') + rows.get('title_menu').I_lufs_enc, -35), 'title_menu → -35 LUFS');
  assert.ok(near(db('war') + rows.get('war').I_lufs_enc, -29), 'war → -29 LUFS');
  assert.ok(near(db('castle_siege') + rows.get('castle_siege').I_lufs_enc, -29), 'castle_siege → -29 LUFS');
  assert.ok(near(db('victory') + rows.get('victory').I_lufs_enc, -23), 'victory → -23 LUFS');
  assert.ok(near(db('defeat') + rows.get('defeat').I_lufs_enc, -23), 'defeat → -23 LUFS');
  for (const t of MANIFEST.tracks) {
    const g = gainFor(t);
    assert.ok(g > 0 && g <= 1, `${t.state} gain ${g}`);
    // the true peak after the gain stays under -1 dBTP (EBU R128 / H.872 / ASWG-R001) with a wide margin
    assert.ok(t.TP_dbtp_enc + 20 * Math.log10(g) <= -1, `${t.state} peak ${t.TP_dbtp_enc + 20 * Math.log10(g)} dBTP`);
  }
  // the loudest bed the music plays (-29 LUFS) is under the whole-output ceiling (H.872 -23 ±2, ASWG-R001 -24 ±2 home)
  assert.ok(Math.max(BANDS.explore, BANDS.combat) < -24 - 2);
  // no gain above unity even for a quiet file
  assert.equal(gainFor({ state: 'map_peace', I_lufs_enc: -40 }), 1);
  assert.equal(gainFor({ state: 'map_peace' }), 0);
});

test('the pack: 12 state-named files, sizes as measured, loop beds and one-shot stingers (swap = file + manifest row, never v1/v2)', () => {
  assert.equal(MANIFEST.schema, 1);
  assert.equal(MANIFEST.tracks.length, 12);
  for (const t of MANIFEST.tracks) {
    assert.equal(t.file, `${t.state}.mp3`, 'the file is named by its state');
    assert.equal(statSync(new URL(t.file, PACK)).size, t.enc_bytes, `${t.file} is the measured file`);
    assert.equal(t.loop, !['victory', 'defeat'].includes(t.state));
  }
  const m = tracksOf(MANIFEST);
  assert.deepEqual([...m.keys()].sort(), MANIFEST.tracks.map(t => t.state).sort());
  // the code names states only: no take name (v1 / v2) anywhere in the player or the demo's state module
  for (const f of ['../../permutation-server/web/frontier/fx/music.mjs', '../demo/src/bgmhud.mjs']) {
    const s = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /_v\d\.mp3|main_theme/, f);
  }
  // every state is either wired to a demo signal or listed as not wired (its file stays in the pack)
  assert.deepEqual([...WIRED, ...UNWIRED].sort(), MANIFEST.tracks.map(t => t.state).sort());
  // a bad row is left out, not played
  assert.equal(tracksOf({ tracks: [{ state: 'war', file: '../x.mp3', I_lufs_enc: -16 }, { state: 'war', file: 'war.mp3' }] }).size, 0);
});

test('state → bed: title, the nation picker, a trader\'s panel, siege, war, peace; one-shot result stingers', () => {
  assert.equal(bedFor({ titleUp: true, joined: true, combat: 'war' }), 'title');
  assert.equal(bedFor({ joined: false }), 'title_menu');
  assert.equal(bedFor({ joined: true }), 'map_peace');
  assert.equal(bedFor({ joined: true, combat: 'war' }), 'war');
  assert.equal(bedFor({ joined: true, combat: 'siege' }), 'castle_siege');
  assert.equal(bedFor({ joined: true, trader: true, combat: 'war' }), 'caravan_trade');
  assert.equal(bedFor({ joined: false, trader: true }), 'title_menu');
  assert.equal(stingFor(null), null);
  assert.equal(stingFor({ result: null }), null);
  assert.deepEqual(stingFor({ posted: 10, result: { state: 'won', bell: 90 } }), { state: 'victory', key: '10:90:won' });
  assert.deepEqual(stingFor({ posted: 10, result: { state: 'lost', bell: 95 } }), { state: 'defeat', key: '10:95:lost' });
  // no day / night: the demo has no time-of-day signal, so night_ambient is never chosen
  const all = new Set();
  for (const titleUp of [false, true]) for (const joined of [false, true]) for (const trader of [false, true]) for (const combat of [null, 'war', 'siege']) all.add(bedFor({ titleUp, joined, trader, combat }));
  assert.deepEqual([...all].sort(), ['caravan_trade', 'castle_siege', 'map_peace', 'title', 'title_menu', 'war']);
  for (const s of UNWIRED) assert.ok(!all.has(s), `${s} is not chosen`);
});

test('combat: the viewer\'s new clashes start war (siege on a flag castle\'s tile) for 0 A.D.\'s ~19 s; a reload\'s old clashes do not', () => {
  assert.equal(WAR_HOLD_MS, 19_200);
  const step = combatTracker();
  const castles = [{ nation: 2, p: 1, q: -1, tile: 7 }];
  const old = [{ p: 0, q: 0, tile: 3, bell: 20 }];
  assert.equal(step({ ownClashes: old, castles, turn: 40, now: 0 }), null, 'the first look is the baseline');
  assert.equal(step({ ownClashes: old, castles, turn: 40, now: 500 }), null);
  // a clash restored late (clashkeep after a reload) from long ago is not a fight now
  assert.equal(step({ ownClashes: [...old, { p: 0, q: 0, tile: 4, bell: 25 }], castles, turn: 40, now: 700 }), null);
  const a = [...old, { p: 0, q: 0, tile: 4, bell: 25 }, { p: 0, q: 0, tile: 5, bell: 40 }];
  assert.equal(step({ ownClashes: a, castles, turn: 40, now: 1000 }), 'war');
  assert.equal(step({ ownClashes: a, castles, turn: 41, now: 1000 + WAR_HOLD_MS - 1 }), 'war');
  assert.equal(step({ ownClashes: a, castles, turn: 41, now: 1000 + WAR_HOLD_MS }), null, 'back to peace after the hold');
  const b = [...a, { p: 1, q: -1, tile: 7, bell: 43 }];
  assert.equal(step({ ownClashes: b, castles, turn: 43, now: 30_000 }), 'siege');
  // a clash in the castle's province but not on its tile is war, not a siege
  const c = [...b, { p: 1, q: -1, tile: 8, bell: 44 }];
  assert.equal(step({ ownClashes: c, castles, turn: 44, now: 31_000 }), 'war');
});

test('lazy load: nothing is fetched before the first gesture; then the manifest and ONE bed, streamed (preload none, <audio>)', async () => {
  const h = harness();
  h.music.want({ bed: 'title_menu' });
  await tick(); await tick();
  assert.equal(h.fetched.length, 0, 'no manifest before the gesture');
  assert.equal(h.elements.length, 0, 'no audio element (so no mp3 request) before the gesture');
  h.music.unlock();
  await tick(); await tick();
  assert.deepEqual(h.fetched, ['https://r0ze998.github.io/wylls/frontier/bgm/MANIFEST.json']);
  assert.equal(h.elements.length, 2, 'the pool of two elements, made in the gesture');
  assert.equal(h.elements[0].src, 'https://r0ze998.github.io/wylls/frontier/bgm/title_menu.mp3');
  assert.equal(h.elements[1].src, '', 'the other one waits with no file (nothing fetched for it)');
  assert.equal(h.elements[0].preload, 'none');
  assert.equal(h.elements[0].loop, true);
  assert.equal(h.elements[0].paused, false);
  assert.equal(h.music.state, 'title_menu');
  // music off before the gesture: still nothing at all after it
  const s = memStorage(); s.setItem(BGM_KEY, JSON.stringify({ v: 1, on: false }));
  const off = harness({ storage: s });
  off.music.want({ bed: 'map_peace' }); off.music.unlock();
  await tick(); await tick();
  assert.equal(off.fetched.length + off.elements.length, 0);
});

test('crossfade: an immediate ~2 s linear fade (howler fade / Godot FADE_CROSS), the old bed stopped and released after it', async () => {
  assert.equal(FADE_MS, 2000);
  const h = harness();
  const g = tracksOf(MANIFEST);
  h.music.unlock(); h.music.want({ bed: 'map_peace' });
  await tick(); await tick();
  await h.advance(2100);
  const peace = h.elements[0];
  assert.ok(Math.abs(peace.volume - g.get('map_peace').gain) < 1e-9, 'faded in to its gain');
  h.music.want({ bed: 'war' });
  await tick();
  const war = h.elements[1];
  assert.equal(war.src.endsWith('/war.mp3'), true);
  await h.advance(1000);
  assert.ok(Math.abs(peace.volume - g.get('map_peace').gain / 2) < 0.01, `old bed half way at 1 s (${peace.volume})`);
  assert.ok(Math.abs(war.volume - g.get('war').gain / 2) < 0.01, `new bed half way at 1 s (${war.volume})`);
  assert.equal(peace.paused, false);
  await h.advance(1050);
  assert.equal(peace.paused, true, 'the old bed is paused after the fade');
  assert.equal(peace.src, '', 'and its file let go (no more streaming)');
  assert.ok(Math.abs(war.volume - g.get('war').gain) < 1e-9);
  assert.equal(h.music.voices, 1);
  // the same bed again: nothing new
  h.music.want({ bed: 'war' }); await tick();
  assert.equal(h.elements.length, 2);
});

test('victory / defeat play once, then the bed comes back; the same result does not play again', async () => {
  const h = harness();
  h.music.unlock(); h.music.want({ bed: 'map_peace' });
  await tick(); await tick(); await h.advance(2100);
  const sting = { state: 'victory', key: '10:90:won' };
  h.music.want({ bed: 'map_peace', sting }); await tick();
  assert.equal(h.music.state, 'victory');
  const v = h.elements[1];
  assert.equal(v.loop, false, 'a one-shot');
  // the bed may change under the stinger: it waits
  h.music.want({ bed: 'war', sting }); await tick();
  assert.equal(h.music.state, 'victory');
  await h.advance(5000);
  v.fire('ended'); await tick(); await tick();
  assert.equal(h.music.state, 'war', 'after the stinger: the bed the game is in');
  h.music.want({ bed: 'war', sting }); await tick();
  assert.equal(h.music.state, 'war', 'the same result is not played twice');
  assert.equal(h.plays.filter(x => x.src.endsWith('/victory.mp3')).length, 1, 'the stinger played once');
  assert.equal(h.elements.length, 2, 'peace, victory, war on the same two elements');
  // a stinger that cannot play gives the bed back
  h.music.want({ bed: 'war', sting: { state: 'defeat', key: 'x' } }); await tick();
  assert.equal(h.music.state, 'defeat');
  h.elements.find(e => e.src.endsWith('/defeat.mp3')).fire('error'); await tick(); await tick();
  assert.equal(h.music.state, 'war');
});

test('prefs: music on/off is remembered apart from the UI sound mute; off fades out and stops; on comes back to the bed', async () => {
  const storage = memStorage();
  const h = harness({ storage });
  assert.equal(h.music.on, true, 'on by default');
  h.music.unlock(); h.music.want({ bed: 'map_peace' });
  await tick(); await tick(); await h.advance(2100);
  h.music.setOn(false);
  assert.deepEqual(JSON.parse(storage.getItem(BGM_KEY)), { v: 1, on: false });
  assert.equal(storage.getItem(MUTE_KEY), null, 'the UI sound mute is not touched');
  await h.advance(500);
  assert.equal(h.elements[0].paused, true);
  assert.equal(h.music.state, null);
  // a new page on the same device: still off; the UI sound is its own (audio.mjs, unchanged)
  const again = harness({ storage });
  assert.equal(again.music.on, false);
  // the UI sound's mute is its own key (audio.mjs, unchanged): setting it leaves the music's choice alone
  storage.setItem(MUTE_KEY, JSON.stringify({ v: 1, muted: true }));
  assert.equal(harness({ storage }).music.on, false);
  const audio = readFileSync(new URL('../../permutation-server/web/frontier/fx/audio.mjs', import.meta.url), 'utf8');
  assert.match(audio, /export const MUTE_KEY = 'ps-ffx:v1';/);
  assert.doesNotMatch(audio, /bgm/);
  // the key is not a ps- key: the demo clears ps-* (but the language) when its world starts fresh (src/boot.mjs)
  assert.ok(!BGM_KEY.startsWith('ps-'));
  h.music.setOn(true); await tick(); await tick();
  assert.equal(h.music.state, 'map_peace');
});

test('swap a take: a new file under the same state name + its manifest row → the page asks for the state file at the new gain', async () => {
  const swapped = structuredClone(MANIFEST);
  const row = swapped.tracks.find(t => t.state === 'map_peace');
  Object.assign(row, { take: 'map_peace_v2.mp3', I_lufs_enc: -18.7, enc_bytes: 123 });
  const h = harness({ manifest: swapped });
  h.music.unlock(); h.music.want({ bed: 'map_peace' });
  await tick(); await tick(); await h.advance(2100);
  assert.equal(h.elements[0].src, 'https://r0ze998.github.io/wylls/frontier/bgm/map_peace.mp3', 'still the state-named file');
  assert.ok(Math.abs(h.elements[0].volume - 10 ** ((-35 + 18.7) / 20)) < 1e-9, 'its gain follows the new row');
});

test('the settings row and the page wiring: "Music" next to "Sound", only where a music pack exists', () => {
  const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
  const i = app.indexOf('data-act="fx-sound"'), j = app.indexOf('data-act="fx-music"');
  assert.ok(i > 0 && j > i && j - i < 1200, 'the music row follows the sound row');
  assert.match(app, /\$\{globalThis\.__fxMusic \? html`<div class="choice-row"/);
  assert.match(app, /'fx-music': d => \{ globalThis\.__fxMusic\?\.setOn\(d\.v === 'on'\)/);
  const en = readFileSync(new URL('../../permutation-server/web/lang/en-frontier-play.mjs', import.meta.url), 'utf8');
  assert.match(en, /'音楽': 'Music'/);
  const entry = readFileSync(new URL('../demo/src/page-app.mjs', import.meta.url), 'utf8');
  assert.match(entry, /startMusic\(\{ FS: fstate\.FS, invalidate: fstate\.invalidate \}\)/);
  // the UI synth is unchanged: still file-free, still its own master
  const audio = readFileSync(new URL('../../permutation-server/web/frontier/fx/audio.mjs', import.meta.url), 'utf8');
  assert.match(audio, /const MASTER = 0\.5;/);
  assert.doesNotMatch(audio, /music\.mjs|\.mp3/);
});

test('combat with the page\'s REAL listing lag: a clash listed ~2 turns after its bell (hud/feed.mjs ownClashesFrom) is war (verify-bgm B1)', () => {
  assert.equal(LIST_LAG_TURNS, 4);
  // the page's own list, built the way app.mjs builds it: a march row whose pipeline turns 'resolved' in a later snapshot
  const snap = (bell, marches) => ({ bell, marches: new Map(marches.map((m, i) => [`m${i}`, m])), fights: new Map() });
  const home = { p: 0, q: 0, tile: 3 }, castle = { p: 1, q: -1, tile: 7 }, castles = [{ nation: 2, ...castle }];
  const step = combatTracker();
  let list = [], prev = null;
  const at = (bell, marches, now) => { const next = snap(bell, marches); list = ownClashesFrom(list, prev, next); prev = next; return step({ ownClashes: list, castles, turn: bell, now }); };
  assert.equal(at(120, [], 0), null, 'the first look: the baseline');
  // a march to home province, arriving at bell 124: still pending at 124 and 125, resolved in the snapshot of turn 126
  assert.equal(at(124, [{ dest: home, bell: 124, pipeline: 'pending' }], 1000), null);
  assert.equal(at(125, [{ dest: home, bell: 124, pipeline: 'pending' }], 2000), null);
  assert.equal(list.length, 0, 'nothing listed yet: the page has not seen it resolved');
  assert.equal(at(126, [{ dest: home, bell: 124, pipeline: 'resolved' }], 3000), 'war', 'listed at turn 126 for bell 124: a fight now');
  assert.equal(list[0].bell, 124);
  assert.equal(step({ ownClashes: list, castles, turn: 127, now: 3000 + WAR_HOLD_MS - 1 }), 'war', 'held from when it was listed');
  // a castle march whose row leaves the list after its turn (the other way ownClashesFrom lists a clash): bell 126 → turn 128
  at(127, [{ dest: castle, bell: 126, pipeline: 'pending' }], 30_000);
  assert.equal(at(129, [], 31_000), 'siege', 'gone from the rows at turn 129, bell 126: a siege now');
  // the old guard (bell < turn - 1) would have dropped both: the regression this test is for
  assert.ok(124 < 126 - 1 && 126 < 129 - 1);
  // a reload's restored list arriving after the first look: old bells are still not a fight now
  const r = combatTracker();
  assert.equal(r({ ownClashes: [], castles, turn: 200, now: 0 }), null);
  assert.equal(r({ ownClashes: [{ ...home, bell: 150 }, { ...castle, bell: 195 }], castles, turn: 200, now: 500 }), null);
  assert.equal(r({ ownClashes: [{ ...home, bell: 196 }], castles, turn: 200, now: 600 }), 'war', 'within the listing lag: a fight');
});

test('per-element gesture rule (Chromium user-gesture-required / iOS): the elements unlocked at the first gesture play a change made without one (verify-bgm B2)', async () => {
  const h = harness({ perElement: true });
  h.music.want({ bed: 'title_menu' });
  h.gesture(() => h.music.unlock());
  await tick(); await tick(); await h.advance(2100);
  assert.equal(h.music.state, 'title_menu');
  assert.ok(h.elements.every(e => e.unlocked), 'both pooled elements unlocked in the gesture');
  // no gesture from here on: join → peace, a fight → war, then an idle player loses → defeat, then the bed
  for (const [bed, sting] of [['map_peace', null], ['war', null], ['castle_siege', null], ['map_peace', { state: 'defeat', key: '1:99:lost' }]]) {
    h.music.want({ bed, sting }); await tick(); await tick(); await h.advance(2100);
    assert.equal(h.music.state, sting?.state ?? bed, `${sting?.state ?? bed} plays with no gesture`);
  }
  assert.equal(h.plays.filter(x => !x.ok).length, 0, 'no play refused');
  assert.deepEqual(h.music.log.errors, []);
  assert.equal(h.elements.length, 2, 'never a new element');
  const d = h.elements.find(e => e.src.endsWith('/defeat.mp3'));
  assert.equal(d.paused, false);
  d.fire('ended'); await tick(); await tick();
  assert.equal(h.music.state, 'map_peace', 'the bed again after the defeat stinger');
  // three changes inside one fade: the element still fading out is taken, no third element
  h.music.want({ bed: 'war' }); await tick(); await h.advance(300);
  h.music.want({ bed: 'map_peace' }); await tick(); await h.advance(300);
  h.music.want({ bed: 'castle_siege' }); await tick(); await tick(); await h.advance(2100);
  assert.equal(h.music.state, 'castle_siege');
  assert.equal(h.elements.length, 2);
  assert.equal(h.plays.filter(x => !x.ok).length, 0);
  assert.equal(h.music.voices, 1);
});

test('a refused play is not retried per tick: once, then again at the next gesture; a file that cannot play is not asked again either', async () => {
  const h = harness({ refuse: 'NotAllowedError' });
  h.gesture(() => h.music.unlock()); h.music.want({ bed: 'map_peace' });
  await tick(); await tick();
  for (let i = 0; i < 40; i++) { h.music.want({ bed: 'map_peace', sting: i === 5 ? { state: 'defeat', key: 'k' } : null }); await tick(); await h.advance(500); }
  assert.equal(h.plays.length, 1, `one try until a gesture (${h.plays.length})`);
  assert.equal(h.music.state, null, 'silent, not stuck on a refused voice');
  assert.equal(h.music.log.errors.length, 1);
  assert.ok(h.music.log.requests.length <= 50);
  h.gesture(() => h.music.unlock()); await tick(); await tick();
  assert.equal(h.plays.length, 2, 'the next gesture tries again');
  // a file that cannot play (404, NotSupportedError): not asked again per tick either
  const n = harness({ refuse: 'NotSupportedError' });
  n.gesture(() => n.music.unlock()); n.music.want({ bed: 'map_peace' });
  await tick(); await tick();
  for (let i = 0; i < 20; i++) { n.music.want({ bed: 'map_peace' }); await tick(); await n.advance(500); }
  assert.equal(n.plays.length, 1);
  assert.equal(n.music.log.requests.filter(x => x === 'map_peace.mp3').length, 1);
});

// ------------------------------------------------------------------ fix-bgm2: r0ze 2026-11-30 17:17 answers
// A fake demo for the page's driver: its world's goal record (the result) and the save's sections, kept in `sections`
// (what a reload of the same world reads back; a fresh world has none).
function fakeDemo({ result = null, sections = new Map() } = {}) {
  const goal = { posted: 10, turn: 140, castles: [], ...(result ? { result } : {}) };
  return { sections, goal, demo: () => ({ world: async () => ({ goal: () => goal }), section: { get: n => (sections.has(n) ? structuredClone(sections.get(n)) : null), set: (n, v) => { sections.set(n, structuredClone(v)); return true; } } }) };
}
const joinedFS = () => ({ titleUp: false, land: { stage: 'holding' }, ownClashes: [] });
const victoryPlays = h => h.plays.filter(x => x.ok && x.src.endsWith('/victory.mp3')).length;
async function lookAt(h, tick, n = 3) { for (let i = 0; i < n; i++) { await tick(); await h.advance(500); } }

test('Q-VBGM2-1 B: the result stinger plays only when the result is NEW — a reload of the finished world does not play it again; a fresh world does', async () => {
  const { musicDriver, SECTION, toldOf, TOLD_MAX } = await import('../demo/src/bgmhud.mjs');
  const world = fakeDemo({ result: { state: 'won', bell: 129 } });
  // the page where the world is won: victory plays once and is told in the save's own section
  const a = harness();
  a.music.unlock();
  const tickA = musicDriver({ FS: joinedFS(), music: a.music, doc: null, demo: world.demo });
  await lookAt(a, tickA);
  assert.equal(a.music.state, 'victory');
  assert.equal(victoryPlays(a), 1);
  assert.deepEqual(world.sections.get(SECTION), { v: 1, told: ['10:129:won'] }, 'told in the save section bgm');
  // a reload of that world (same save): the bed, never the stinger again — before and after a gesture, over many looks
  const b = harness();
  const tickB = musicDriver({ FS: joinedFS(), music: b.music, doc: null, demo: world.demo });
  await lookAt(b, tickB, 2);
  b.music.unlock();
  await lookAt(b, tickB, 6);
  assert.equal(b.music.state, 'map_peace');
  assert.equal(victoryPlays(b), 0, 'no victory on the reload');
  assert.ok(b.plays.every(x => !/victory|defeat/.test(x.src)));
  // a fresh world (Start over / Play again: no save, no section) that is won again: its own result plays
  const fresh = fakeDemo({ result: { state: 'won', bell: 129 } });
  const c = harness();
  c.music.unlock();
  await lookAt(c, musicDriver({ FS: joinedFS(), music: c.music, doc: null, demo: fresh.demo }));
  assert.equal(victoryPlays(c), 1, 'a fresh world\'s result is new');
  // music off when the result came: not told (it never sounded) — it plays at the next page that can play it
  const quiet = fakeDemo({ result: { state: 'lost', bell: 156 } });
  const storage = memStorage();
  const d = harness({ storage });
  d.music.setOn(false); d.music.unlock();
  await lookAt(d, musicDriver({ FS: joinedFS(), music: d.music, doc: null, demo: quiet.demo }));
  assert.equal(quiet.sections.has(SECTION), false, 'nothing sounded: nothing told');
  const e = harness();
  e.music.unlock();
  await lookAt(e, musicDriver({ FS: joinedFS(), music: e.music, doc: null, demo: quiet.demo }));
  assert.equal(e.plays.filter(x => x.ok && x.src.endsWith('/defeat.mp3')).length, 1);
  assert.deepEqual(quiet.sections.get(SECTION), { v: 1, told: ['10:156:lost'] });
  // a refused play (no gesture yet on a per-element browser) is not told either
  const refused = fakeDemo({ result: { state: 'won', bell: 129 } });
  const f = harness({ refuse: 'NotAllowedError' });
  f.music.unlock();
  await lookAt(f, musicDriver({ FS: joinedFS(), music: f.music, doc: null, demo: refused.demo }));
  assert.equal(refused.sections.has(SECTION), false, 'a refused stinger is not told');
  // the section's reader: only {v: 1, told: [string]}, at most TOLD_MAX
  assert.deepEqual(toldOf(null), []); assert.deepEqual(toldOf({ v: 2, told: ['a'] }), []); assert.deepEqual(toldOf({ v: 1, told: 'a' }), []);
  assert.deepEqual(toldOf({ v: 1, told: ['a', 3, 'b'] }), ['a', 'b']);
  assert.equal(toldOf({ v: 1, told: Array.from({ length: 20 }, (_, i) => `k${i}`) }).length, TOLD_MAX);
});

test('Q-BGM-4: the top bar\'s speaker mutes ALL — UI sound and music; a press with anything on turns both off, with both off turns both on', async () => {
  const { speakerOn, speakerPress } = await import('../../permutation-server/web/frontier/fx/speaker.mjs');
  const fakeAudio = (muted = false) => ({ muted, setMuted(v) { this.muted = !!v; return this.muted; }, toggle() { return this.setMuted(!this.muted); } });
  const storage = memStorage();
  const h = harness({ storage });
  h.music.unlock(); h.music.want({ bed: 'map_peace' });
  await tick(); await tick(); await h.advance(2100);
  const a = fakeAudio(false);
  assert.equal(speakerOn(a, h.music), true);
  assert.equal(speakerPress(a, h.music), false, 'press: everything off');
  assert.equal(a.muted, true, 'UI sound muted');
  assert.equal(h.music.on, false, 'music off too');
  assert.deepEqual(JSON.parse(storage.getItem(BGM_KEY)), { v: 1, on: false }, 'the music\'s off is remembered as its own switch is');
  await h.advance(500);
  assert.equal(h.music.state, null); assert.equal(h.elements[0].paused, true, 'the bed stopped');
  assert.equal(speakerOn(a, h.music), false);
  assert.equal(speakerPress(a, h.music), true, 'press again: everything on');
  assert.equal(a.muted, false); assert.equal(h.music.on, true);
  await tick(); await tick();
  assert.equal(h.music.state, 'map_peace', 'the bed comes back');
  // one of the two on (the settings rows set one each): the speaker shows on, and a press turns the other off too
  a.setMuted(true);
  assert.equal(speakerOn(a, h.music), true, 'music alone on: the speaker shows on');
  speakerPress(a, h.music);
  assert.equal(a.muted, true); assert.equal(h.music.on, false);
  h.music.setOn(false); a.setMuted(false);
  assert.equal(speakerOn(a, h.music), true, 'UI sound alone on: on');
  speakerPress(a, h.music);
  assert.equal(a.muted, true); assert.equal(h.music.on, false);
  // a page without music (the live page): the UI sound alone, as before
  const b = fakeAudio(false);
  assert.equal(speakerPress(b, null), false); assert.equal(b.muted, true);
  assert.equal(speakerPress(b, null), true); assert.equal(b.muted, false);
  // an audio handle with toggle() only still flips
  const t = { muted: false, toggle() { this.muted = !this.muted; } };
  speakerPress(t, null); assert.equal(t.muted, true);
  // the page wires the button through it (and only the settings rows set one each)
  const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
  assert.match(app, /import \{ speakerOn, speakerPress \} from '\.\/fx\/speaker\.mjs';/);
  assert.match(app, /  sound: \(\) => \{ try \{ const a = globalThis\.__fxAudio; if \(a\) speakerPress\(a, globalThis\.__fxMusic \?\? null\);/);
  assert.match(app, /const on = speakerOn\(a, m\);/);
  assert.match(app, /'fx-sound': d => \{ fxAudio\(\)\.setMuted\(d\.v !== 'on'\);/);
  assert.match(app, /'fx-music': d => \{ globalThis\.__fxMusic\?\.setOn\(d\.v === 'on'\)/);
});
