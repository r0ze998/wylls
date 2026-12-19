// v1-live-bgm (Public Persistent World v1, pillar 5a): the live shared map plays the demo's background music and shows
// its on / off switch. The pack lives in web/frontier/bgm/ (served by the herald's --web as audio/mpeg in byte ranges;
// the demo build copies the files its MANIFEST lists), web/frontier/livemusic.mjs starts the same player (fx/music.mjs)
// on the live page, and the demo build drops that start (its bundle has its own, demo/src/bgmhud.mjs).
// Fakes only: no browser, no audio, no network. The served path against a real herald is
// web-frontier-live-bgm-herald.test.mjs (local-only: it starts a herald).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { LIVE_WIRED, liveBedFor, liveDriver, startLiveMusic } from '../../permutation-server/web/frontier/livemusic.mjs';
import { WAR_HOLD_MS, LIST_LAG_TURNS, combatTracker } from '../../permutation-server/web/frontier/fx/musicbed.mjs';
import * as demoHud from '../demo/src/bgmhud.mjs';
import { BGM_KEY } from '../../permutation-server/web/frontier/fx/music.mjs';

const FRONTIER = new URL('../../permutation-server/web/frontier/', import.meta.url);
const PACK = new URL('bgm/', FRONTIER);
const read = u => readFileSync(u, 'utf8');
const MANIFEST = JSON.parse(read(new URL('MANIFEST.json', PACK)));

test('the pack is in the web tree once: web/frontier/bgm/ (the old demo/bgm/ is gone), every listed file at its measured size', () => {
  assert.equal(existsSync(new URL('../demo/bgm/', import.meta.url)), false, 'no second copy in the demo');
  assert.equal(MANIFEST.schema, 1);
  for (const t of MANIFEST.tracks) {
    assert.equal(t.file, `${t.state}.mp3`);
    assert.equal(statSync(new URL(t.file, PACK)).size, t.enc_bytes, t.file);
  }
  // the demo build reads it from there and still copies only the listed files (the web tree copy skips the folder)
  const build = read(new URL('../demo/build.mjs', import.meta.url));
  assert.match(build, /const BGM = join\(WEB, 'frontier', 'bgm'\), manifest/);
  const m = /^const SKIP = (\[.*\]);$/m.exec(build);
  const SKIP = (opt => eval(m[1]))({ 'arena-walk': false }); // eslint-disable-line no-eval
  for (const f of ['/x/web/frontier/bgm', '/x/web/frontier/bgm/war.mp3', '/x/web/frontier/bgm/README.md', '/x/web/frontier/livemusic.mjs']) assert.ok(SKIP.some(re => re.test(f)), f);
  for (const f of ['/x/web/frontier/fx/music.mjs', '/x/web/frontier/fx/musicbed.mjs', '/x/web/frontier/bgmx.mjs']) assert.ok(!SKIP.some(re => re.test(f)), f);
});

test('the live page loads its music start after app.mjs; the demo build drops that tag and check.mjs holds it out', () => {
  const page = read(new URL('index.html', FRONTIER));
  const tag = '<script type="module" src="livemusic.mjs"></script>\n';
  assert.equal(page.split(tag).length, 2, 'once');
  assert.ok(page.indexOf(tag) === page.indexOf('<script type="module" src="app.mjs"></script>\n') + '<script type="module" src="app.mjs"></script>\n'.length, 'right after app.mjs');
  assert.doesNotMatch(page, /\.mp3/, 'the page names no music file (nothing to preload)');
  const build = read(new URL('../demo/build.mjs', import.meta.url));
  assert.ok(build.includes(`const LIVE_MUSIC = '<script type="module" src="livemusic.mjs"></script>\\n';`));
  assert.ok(build.includes("if (f === 'index.html') { if (s.split(LIVE_MUSIC).length !== 2) throw"), 'a build without the tag stops');
  assert.ok(read(new URL('../demo/check.mjs', import.meta.url)).includes("check(!s.includes('livemusic.mjs')"));
});

test('live states: the map bed, war while the viewer fights, silence under the title scene (the title song stays out)', () => {
  assert.equal(liveBedFor({}), 'map_peace');
  assert.equal(liveBedFor({ combat: 'war' }), 'war');
  assert.equal(liveBedFor({ combat: 'siege' }), 'war', 'no flag-castle list on the live page: a siege is war');
  assert.equal(liveBedFor({ titleUp: true, combat: 'war' }), null);
  assert.deepEqual([...LIVE_WIRED], ['map_peace', 'war']);
  const states = new Set(MANIFEST.tracks.map(t => t.state));
  for (const s of LIVE_WIRED) assert.ok(states.has(s), s);
  assert.ok(!LIVE_WIRED.includes('title') && !LIVE_WIRED.includes('title_menu'), 'no title usage on the live page (brief 2026-12-19)');
  const src = read(new URL('livemusic.mjs', FRONTIER));
  assert.doesNotMatch(src, /'title(?:_menu)?'/, 'the live start names no title state');
});

test('the fight tracker is the demo\'s own (moved to fx/musicbed.mjs, re-exported by bgmhud.mjs unchanged)', () => {
  assert.equal(demoHud.combatTracker, combatTracker);
  assert.equal(demoHud.WAR_HOLD_MS, WAR_HOLD_MS);
  assert.equal(demoHud.LIST_LAG_TURNS, LIST_LAG_TURNS);
  assert.equal(WAR_HOLD_MS, 19_200);
  assert.equal(LIST_LAG_TURNS, 4);
});

function fakeMusic() { const wants = []; return { wants, want(w) { wants.push(w); } }; }

test('liveDriver: a newly listed clash of this turn is war for WAR_HOLD_MS; the first look\'s list and an old clash are not', () => {
  let t = 1_000;
  const FS = { titleUp: false, nowBell: 50, ownClashes: [{ p: 0, q: 0, tile: 3, bell: 40 }] };
  const music = fakeMusic();
  const tick = liveDriver({ FS, music, now: () => t });
  tick();
  assert.deepEqual(music.wants.at(-1), { bed: 'map_peace', sting: null }, 'the first look is the baseline');
  FS.ownClashes = [{ p: 1, q: 0, tile: null, bell: 40 }, ...FS.ownClashes];
  t += 500; tick();
  assert.equal(music.wants.at(-1).bed, 'map_peace', `a clash older than ${LIST_LAG_TURNS} turns: a reload's restored list`);
  FS.ownClashes = [{ p: 2, q: 1, tile: 5, bell: 49 }, ...FS.ownClashes];
  t += 500; tick();
  assert.equal(music.wants.at(-1).bed, 'war');
  t += WAR_HOLD_MS - 1; tick();
  assert.equal(music.wants.at(-1).bed, 'war');
  t += 2; tick();
  assert.equal(music.wants.at(-1).bed, 'map_peace', 'peace again after the hold');
  FS.titleUp = true; tick();
  assert.equal(music.wants.at(-1).bed, null, 'the title scene is silent');
  assert.ok(music.wants.every(w => w.sting === null), 'no result stinger in a continuous world');
});

test('startLiveMusic: makes __fxMusic (the settings switch) once, fetches nothing before a gesture, follows wylls-bgm:v1', async () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, '__fxMusic');
  const fetchWas = globalThis.fetch, lsWas = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const fetched = [], listeners = [], intervals = [];
  globalThis.fetch = async u => { fetched.push(String(u)); return { ok: false }; };
  const store = new Map([[BGM_KEY, JSON.stringify({ v: 1, on: false })]]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } });
  try {
    delete globalThis.__fxMusic;
    const doc = { addEventListener: (type, fn) => listeners.push(type), removeEventListener() {} };
    const m = startLiveMusic({ doc, base: 'http://127.0.0.1:41801/frontier/frontier/bgm/', interval: (fn, ms) => intervals.push(ms) });
    assert.equal(globalThis.__fxMusic, m, 'the handle the settings row and the speaker read');
    assert.equal(startLiveMusic({ doc }), m, 'once');
    assert.equal(m.on, false, 'the device\'s remembered choice (off)');
    assert.deepEqual(intervals, [500]);
    assert.deepEqual(listeners.sort(), ['click', 'keydown', 'pointerdown', 'pointerup', 'touchend']);
    await new Promise(r => setTimeout(r, 10));
    assert.deepEqual(fetched, [], 'nothing before a gesture');
    assert.equal(m.ready, false);
  } finally {
    if (had) Object.defineProperty(globalThis, '__fxMusic', had); else delete globalThis.__fxMusic;
    globalThis.fetch = fetchWas;
    if (lsWas) Object.defineProperty(globalThis, 'localStorage', lsWas); else delete globalThis.localStorage;
  }
});

test('the settings row and the speaker are the demo\'s, shown on any page that has __fxMusic (app.mjs unchanged)', () => {
  const app = read(new URL('app.mjs', FRONTIER));
  assert.match(app, /\$\{globalThis\.__fxMusic \? html`<div class="choice-row" role="group" aria-label="\$\{L`音楽`\}">/);
  assert.match(app, /'fx-music': d => \{ globalThis\.__fxMusic\?\.setOn\(d\.v === 'on'\); invalidate\('panel'\); \},/);
  const player = read(new URL('fx/music.mjs', FRONTIER));
  assert.doesNotMatch(player, /the live page has none/, 'the header says the live map has music now');
  // player text: no wallet / connect / sign-up words in what the live music adds
  for (const f of ['livemusic.mjs', 'fx/musicbed.mjs']) assert.doesNotMatch(read(new URL(f, FRONTIER)).replace(/^\s*\/\/.*$/gm, ''), /wallet|connect|sign.?up/i, f);
});

test('the herald serves the pack: audio/mpeg, never gzipped, byte ranges (server.rs)', () => {
  const rs = read(new URL('../../frontier-node/crates/herald/src/server.rs', import.meta.url));
  assert.match(rs, /"mp3" => "audio\/mpeg",/);
  assert.match(rs, /Some\("webp" \| "png" \| "woff2" \| "ico" \| "gz" \| "mp3" \| "ogg" \| "opus" \| "m4a"\)/);
  assert.match(rs, /pub\(crate\) fn byte_range\(h: &HeaderMap, len: u64, etag: &str\)/);
  assert.match(rs, /\.status\(StatusCode::PARTIAL_CONTENT\)/);
});
