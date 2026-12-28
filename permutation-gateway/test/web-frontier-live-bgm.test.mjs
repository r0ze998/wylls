// v1-live-bgm (Public Persistent World v1, pillar 5a): the live shared map plays the demo's background music and shows
// its on / off switch. The pack lives in web/frontier/bgm/ (served by the herald's --web as audio/mpeg in byte ranges;
// the demo build copies the files its MANIFEST lists), web/frontier/livemusic.mjs starts the same player (fx/music.mjs)
// on the live page, and the demo build drops that start (its bundle has its own, demo/src/bgmhud.mjs).
// Fakes only: no browser, no audio, no network. The served path against a real herald is
// web-frontier-live-bgm-herald.test.mjs (local-only: it starts a herald).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { LIVE_WIRED, LIVE_UNWIRED, RESEARCH_HOLD_MS, TITLE_GRACE, liveBedFor, liveSources, siegeTiles, liveCues, liveStings, achievementsOf, liveDriver, startLiveMusic } from '../../permutation-server/web/frontier/livemusic.mjs';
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

test('live states (p1-live-w4-audio): the title song on the title, the nation sheet, siege / war, the paths, the map; a gate is silent', () => {
  assert.equal(liveBedFor({}), 'map_peace');
  assert.equal(liveBedFor({ combat: 'war' }), 'war');
  assert.equal(liveBedFor({ combat: 'siege' }), 'castle_siege');
  assert.equal(liveBedFor({ titleUp: true, combat: 'war' }), 'title', 'the owner-approved title song (brief 2026-12-23)');
  assert.equal(liveBedFor({ titleUp: true, titleReady: false }), null, 'not within the grace of the unlocking gesture');
  assert.equal(liveBedFor({ gate: true, titleUp: true }), null, 'a local world\'s start gate is silent');
  assert.equal(liveBedFor({ gate: true }), null);
  assert.equal(liveBedFor({ picking: true, combat: 'war', research: true }), 'title_menu');
  assert.equal(liveBedFor({ combat: 'war', exploration: true, research: true }), 'war', 'a fight comes before a path');
  assert.equal(liveBedFor({ exploration: true, research: true }), 'exploration');
  assert.equal(liveBedFor({ research: true }), 'research');
  assert.deepEqual([...LIVE_WIRED], ['title', 'title_menu', 'map_peace', 'war', 'castle_siege', 'exploration', 'research', 'victory', 'defeat']);
  const states = new Set(MANIFEST.tracks.map(t => t.state));
  for (const s of [...LIVE_WIRED, ...LIVE_UNWIRED]) assert.ok(states.has(s), s);
  assert.equal(LIVE_WIRED.length + LIVE_UNWIRED.length, MANIFEST.tracks.length, 'every state of the pack is wired or named as not');
  assert.equal(MANIFEST.tracks.find(t => t.state === 'title').take, 'title_legend_march_v2a.wav', 'the approved take');
  // the bed chooser names no state the pack lacks
  const src = read(new URL('livemusic.mjs', FRONTIER));
  for (const m of src.slice(src.indexOf('export function liveBedFor'), src.indexOf('export function liveGoals')).matchAll(/return (?:titleReady \? )?'(\w+)'/g)) assert.ok(states.has(m[1]), m[1]);
});

const SID = '4';
const wideAnswer = (over = {}) => ({ ok: true, v: 1, kind: 'world-goals', ruleset: 'wide-flags-v1', effects: { money: 'none', chain: 'none' }, season: { seasonId: SID }, bell: 100, goals: [],
  wideFlags: { holdBells: 144, flags: [], standings: [] }, achievements: [], ...over });
const liveFS = (over = {}) => ({ mode: 'play', season: { seasonId: SID }, citizen: { faction: 2 }, holdings: [{}], view: { fog: false }, ...over });

test('liveSources: what app.mjs tells the music, nothing on a page without it; siegeTiles: the devnet judge\'s flags as numbers', () => {
  const g = wideAnswer();
  const flags = [{ kind: 'keep', p: '3', q: '-1', tile: 30, holder: 2 }, { kind: 'keep', p: 'x', q: '9', tile: 30 }, { kind: 'keep', p: '1', q: '1', tile: null }];
  assert.deepEqual(liveSources({}), { picking: false, goals: null, flags: [] });
  assert.deepEqual(liveSources({ musicSources: () => { throw new Error('boom'); } }), { picking: false, goals: null, flags: [] }, 'a failing source costs the signals only');
  assert.deepEqual(liveSources({ musicSources: () => ({ picking: true, goals: null, flags }) }), { picking: true, goals: null, flags: [] }, 'no answer: no flags');
  assert.deepEqual(liveSources({ musicSources: () => ({ picking: false, goals: g, flags }) }), { picking: false, goals: g, flags });
  assert.deepEqual(siegeTiles(g, flags), [{ p: 3, q: -1, tile: 30 }], 'whole numbers and a tile only');
  assert.deepEqual(siegeTiles(null, flags), []);
  assert.deepEqual(siegeTiles({ ruleset: 'flag-keeps-v2' }, [{ p: 1, q: 1, tile: 3 }]), [], 'the local judge\'s flags carry no tile: no siege there');
  // the page's side (app.mjs): a good read of THIS world only, the flags through the fog, the nation sheet by itself
  const app = read(new URL('app.mjs', FRONTIER));
  const at = app.indexOf('FS.musicSources = () => {'), src = app.slice(at, at + 700);
  assert.ok(at > 0);
  assert.match(src, /const b = withDevnetResearch\(worldGoals\.current\(\)\); g = b\?\.read === 'ok' && worldGoals\.sameWorld\(FS, b\.goals\) \? b\.goals : null;/);
  assert.match(src, /if \(g\?\.ruleset === worldGoals\.WIDE_FLAGS_RULESET\) flags = worldGoals\.wideFlagRows\(FS, g\)\.rows;/);
  assert.match(src, /return \{ picking: FS\.mode === 'play' && joinOpen\(FS\) && joinKind\(FS\) === 'nation', goals: g, flags \};/);
  // the music's own module imports none of the page's screens or readers
  const lm = read(new URL('livemusic.mjs', FRONTIER));
  assert.deepEqual([...lm.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]), ['./fstate.mjs', './fx/music.mjs', './fx/musicbed.mjs']);
  assert.match(read(new URL('hud/worldgoals.mjs', FRONTIER)), /export const WIDE_FLAGS_RULESET = 'wide-flags-v1';/);
  assert.match(lm, /const WIDE_FLAGS = 'wide-flags-v1';/);
});

test('liveCues: exploration while the nation holds the marker; research on the lead or for 60 s after its pledged science rose', () => {
  const fs = liveFS(), cues = liveCues();
  const tech = (id, knownBy, pledged) => ({ id, key: `t${id}`, knownBy, mine: { known: knownBy.includes(2), pledged, cost: 100, left: 100 - pledged } });
  const marker = holder => ({ rules: { holdBells: 65, minTroops: 100 }, posted: { p: 1, q: 1, tile: 5, holdBells: 65, minTroops: 100 }, holder, held: 3, left: 62 });
  const g = (techs, m = null) => wideAnswer({ research: { view: { techs } }, ...(m ? { marker: m } : {}) });
  assert.deepEqual(cues(fs, null, 0), { exploration: false, research: false });
  assert.deepEqual(cues(liveFS({ citizen: null }), g([tech(0, [2], 0)], marker(2)), 0), { exploration: false, research: false }, 'no nation: nothing');
  assert.deepEqual(cues(fs, g([tech(0, [], 10), tech(1, [], 0)]), 1_000), { exploration: false, research: false }, 'the first look is the baseline');
  assert.equal(cues(fs, g([tech(0, [], 30), tech(1, [], 0)]), 2_000).research, true, 'pledged rose');
  assert.equal(cues(fs, g([tech(0, [], 30), tech(1, [], 0)]), 2_000 + RESEARCH_HOLD_MS - 1).research, true);
  assert.equal(cues(fs, g([tech(0, [], 30), tech(1, [], 0)]), 2_000 + RESEARCH_HOLD_MS).research, false);
  assert.equal(cues(fs, g([tech(0, [2], 0), tech(1, [1], 0)]), 900_000).research, true, 'no nation knows more');
  assert.equal(cues(fs, g([tech(0, [2, 1], 0), tech(1, [1], 0)]), 900_000).research, false, 'a rival knows more');
  assert.equal(cues(fs, g([], marker(2)), 900_000).exploration, true);
  assert.equal(cues(fs, g([], marker(1)), 900_000).exploration, false);
  assert.equal(cues(fs, g([], { rules: {}, posted: null }), 900_000).exploration, false, 'not posted');
});

test('liveStings: the first answer is the baseline; a new achievement of the viewer\'s nation is victory; a lost round is defeat', () => {
  const fs = liveFS();
  const ach = (p, nationId) => ({ kind: 'keep', p: String(p), q: '0', nation: nationId, bell: 90 });
  let s = liveStings();
  assert.equal(s(fs, null), null);
  assert.equal(s(fs, wideAnswer({ achievements: [ach(1, 2), ach(2, 1)] })), null, 'on record at the first read: old news');
  assert.equal(s(fs, wideAnswer({ achievements: [ach(1, 2), ach(2, 1), ach(3, 1)] })), null, 'a rival\'s flag keep is no defeat (the devnet judge has no lost state)');
  const v = s(fs, wideAnswer({ achievements: [ach(1, 2), ach(2, 1), ach(3, 1), ach(4, 2)] }));
  assert.deepEqual(v, { state: 'victory', key: `${SID}:wide:keep:4,0:` });
  assert.deepEqual(s(fs, wideAnswer({ achievements: [ach(1, 2), ach(2, 1), ach(3, 1), ach(4, 2)] })), v, 'the same key stays asked for (the music plays a key once)');
  assert.deepEqual(s(fs, null), v, 'an unread answer changes nothing');
  // a world-first tech of the viewer's nation; a research part that answers late is old news
  s = liveStings();
  const hist = (...xs) => ({ history: xs.map(([tech, nations]) => ({ tech, bell: 50, nations })) });
  assert.equal(s(fs, wideAnswer({})), null);
  assert.equal(s(fs, wideAnswer({ research: hist([0, [2]]) })), null, 'the research part\'s first answer');
  assert.deepEqual(s(fs, wideAnswer({ research: hist([0, [2]], [1, [1, 2]]) })), { state: 'victory', key: `${SID}:tech:1` });
  assert.deepEqual(s(fs, wideAnswer({ research: hist([0, [2]], [1, [1, 2]], [2, [0]]) })), { state: 'victory', key: `${SID}:tech:1` }, 'a rival\'s world first is silent');
  // the local judge's rounds
  s = liveStings();
  const round = (r, nations) => ({ round: r, bell: 10, nations, prize: {} });
  const local = achievements => ({ ruleset: 'flag-keeps-v2', season: { seasonId: SID }, achievements });
  assert.equal(s(fs, local([round(1, [0])])), null);
  assert.deepEqual(s(fs, local([round(1, [0]), round(2, [1, 3])])), { state: 'defeat', key: `${SID}:round:2` });
  assert.deepEqual(s(fs, local([round(1, [0]), round(2, [1, 3]), round(3, [2])])), { state: 'victory', key: `${SID}:round:3` });
  // another nation (a new viewer): a new baseline
  assert.equal(s(liveFS({ citizen: { faction: 4 } }), local([round(1, [0]), round(2, [1, 3]), round(3, [2]), round(4, [4])])), null);
  assert.deepEqual(achievementsOf(null), []);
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
  const tick = liveDriver({ FS, music, now: () => t, doc: null });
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
  assert.ok(music.wants.every(w => w.sting === null), 'no one-shot without a judge\'s answer');
});

test('liveDriver: the title song waits for the gesture and one look more; a press on Start never asks for it; the gate is silent', () => {
  const FS = { titleUp: true, mode: 'play' };
  const music = fakeMusic(); music.ready = false;
  const gate = { hidden: false };
  const doc = { getElementById: id => (id === 'local-play-gate' ? gate : null) };
  const tick = liveDriver({ FS, music, now: () => 0, doc });
  tick();
  assert.equal(music.wants.at(-1).bed, null, 'the gate');
  gate.hidden = true; tick();
  assert.equal(music.wants.at(-1).bed, null, 'no gesture yet');
  music.ready = true;   // the gesture (a press on the scene, the language key)
  for (let i = 0; i < TITLE_GRACE; i++) { tick(); assert.equal(music.wants.at(-1).bed, null, 'the grace'); }
  tick();
  assert.equal(music.wants.at(-1).bed, 'title');
  FS.titleUp = false; tick();
  assert.equal(music.wants.at(-1).bed, 'map_peace');
  // a press on Start: the gesture unlocks and the title closes before the next look
  const FS2 = { titleUp: true, mode: 'play' }, m2 = fakeMusic(); m2.ready = false;
  const tick2 = liveDriver({ FS: FS2, music: m2, now: () => 0, doc: null });
  tick2(); m2.ready = true; FS2.titleUp = false; tick2(); tick2();
  assert.ok(m2.wants.every(w => w.bed !== 'title'), 'the title song is never asked for');
});

test('liveDriver: the nation sheet, a siege on a flag keep the viewer may see, the marker, and the victory one-shot (not over the title)', () => {
  let t = 0, picking = true;
  const flag = { kind: 'keep', p: '2', q: '1', tile: 30, holder: 2, since: 1, longAt: 145, achieved: null };
  let answer = wideAnswer({ wideFlags: { holdBells: 144, standings: [], flags: [flag] } });
  const FS = { mode: 'play', season: { seasonId: SID }, citizen: null, holdings: [], nowBell: 50, ownClashes: [], titleUp: false,
    musicSources: () => ({ picking, goals: answer, flags: [flag] }) };
  const music = fakeMusic(); music.ready = true;
  const tick = liveDriver({ FS, music, now: () => t, doc: null });
  tick();
  assert.equal(music.wants.at(-1).bed, 'title_menu');
  picking = false; tick();
  assert.equal(music.wants.at(-1).bed, 'map_peace', 'the sheet put away: the map');
  Object.assign(FS, { citizen: { faction: 2 }, holdings: [{ p: 0, q: 0, tile: 1 }] });
  tick();
  assert.deepEqual(music.wants.at(-1), { bed: 'map_peace', sting: null });
  FS.ownClashes = [{ p: 2, q: 1, tile: 30, bell: 50 }];
  t += 500; tick();
  assert.equal(music.wants.at(-1).bed, 'castle_siege');
  t += WAR_HOLD_MS + 1;
  answer = { ...answer, marker: { rules: { holdBells: 65, minTroops: 100 }, posted: { p: 1, q: 1, tile: 5, holdBells: 65, minTroops: 100 }, holder: 2, held: 1, left: 64 } };
  tick();
  assert.equal(music.wants.at(-1).bed, 'exploration');
  answer = { ...answer, achievements: [{ kind: 'keep', p: '2', q: '1', nation: 2, bell: 60 }] };
  FS.titleUp = true; tick();
  assert.equal(music.wants.at(-1).sting, null, 'not over the title');
  FS.titleUp = false; tick();
  assert.deepEqual(music.wants.at(-1).sting, { state: 'victory', key: `${SID}:wide:keep:2,1:` });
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
