// item 25 slice 4 (owner decision Q3 (a), inbox 2026-12-07-1420): a cosmetic is drawn only on its owner's page.
// docs/frontier/COSMETICS-OWNER-ONLY.md. What these tests hold:
//   - the gate (fcosmetics.mjs cosmeticsView): a look for the viewer's OWN village / hosts / name plate, null for every
//     other record — a nation-mate's too — and no looks at all on a page that is not the player's own live view;
//   - the store: this browser only, keyed by world AND viewer: a second player on the same device has none of the first's;
//   - another player's client: with the first player's choice lying in the same storage, the map's plates, the looks card,
//     the chronicle and every other screen are drawn exactly as without any cosmetics (compared call by call / byte by byte);
//   - the choice cannot leave the page: fcosmetics.mjs has no import and names no network, message or address API, only
//     the listed files may name it, and no server, relay, herald or demo result-panel source knows the word.
// Keyless: pure functions, a recording canvas and source text; nothing is signed and no key file is read.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import * as COS from '../../permutation-server/web/frontier/fcosmetics.mjs';
import * as CARD from '../../permutation-server/web/frontier/screens/cosmetics.mjs';
import * as CHRON from '../../permutation-server/web/frontier/screens/chronicle.mjs';
import * as PLATES from '../../permutation-server/web/frontier/map/plates.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { project } from '../../permutation-server/web/map.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import EN from '../../permutation-server/web/lang/en-frontier-play.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const WEB = join(ROOT, 'permutation-server/web');
const read = rel => readFileSync(join(ROOT, rel), 'utf8');
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('dist') || name.startsWith('.')) continue;
    const p = join(dir, name), st = statSync(p);
    if (st.isDirectory()) walk(p, out); else if (/\.(mjs|js|html|css|rs)$/.test(name)) out.push(p);
  }
  return out;
}
/** A storage as the page's ({get, set}) over one Map: one browser's localStorage. */
const browser = () => { const m = new Map(); return { m, get: k => m.get(k) ?? null, set: (k, v) => { m.set(k, v); return true; } }; };
const WORLD = { cluster: 'localnet', programId: 'Prog1111', seasonId: 3 };
const A = 'WalletAaaa', B = 'WalletBbbb';
const homeA = { p: 2, q: 0, tile: 7 }, homeB = { p: 2, q: 0, tile: 20 }, mateOfA = { p: 2, q: 0, tile: 45 };
const ALL = { village: 'lanterns', host: 'plume', banner: 'gilt' };
/** A page that plays as `viewer` with `holdings`, on the browser `storage`. */
const page = (storage, viewer, holdings, extra = {}) => COS.installCosmetics({ storage, read: () => ({ key: viewer ? COS.cosKey(WORLD, viewer) : null, viewer, holdings, mode: 'play', showAll: false, ...extra }) });
/** A context that records what is called on it. */
function recorder() {
  const calls = [];
  return new Proxy({}, { get: (_, k) => (k === 'calls' ? calls : k === 'measureText' ? t => ({ width: String(t).length * 7 }) : k === 'canvas' ? null : typeof k === 'string' ? (...a) => { calls.push([k, ...a]); } : undefined), set: (_, k, v) => { calls.push(['=', k, v]); return true; } });
}
afterEach(() => { COS.installCosmetics({}); setLang('ja'); });

test('the gate: a look for the viewer\'s own village and name plate; null for a nation-mate\'s and for anyone else\'s', () => {
  const v = COS.cosmeticsView({ choice: ALL, viewer: A, holdings: [homeA] });
  assert.equal(v.on, true);
  assert.equal(v.village(homeA), 'lanterns');
  assert.equal(v.banner(homeA), 'gilt');
  assert.deepEqual({ ...v.card(homeA) }, { v: 1, ...ALL });
  // the map's tile shape ({p, pq, idx}; `q` there is the hex's own, not the province's)
  assert.equal(v.village({ p: 2, pq: 0, idx: 7, q: 99 }), 'lanterns');
  for (const other of [homeB, mateOfA, { p: 2, pq: 0, idx: 20 }, { p: 2, q: 1, tile: 7 }, null, undefined, {}]) {
    assert.equal(v.village(other), null);
    assert.equal(v.banner(other), null);
    assert.equal(v.card(other), null);
  }
});

test('the gate: a host token wears the look only when EVERY host in it is one of the viewer\'s own hosts (by holding, never by nation)', () => {
  const v = COS.cosmeticsView({ choice: ALL, viewer: A, holdings: [homeA] });
  const own = new Set(['11', '12']);
  assert.equal(v.host(['11'], own), 'plume');
  assert.equal(v.host([11n, '12'], own), 'plume');
  assert.equal(v.host(['11', '99'], own), null, 'a token that mixes a nation-mate\'s host in');
  assert.equal(v.host(['99'], own), null);
  assert.equal(v.host([], own), null, 'no host: nobody\'s');
  assert.equal(v.host(['11'], null), null, 'no list of the viewer\'s hosts: nobody\'s');
  assert.equal(v.host(undefined, own), null);
  assert.equal(v.host(['11'], new Set()), null);
});

test('the gate: no looks at all without a viewer, on a spectator\'s or practice page, on the whole-map view, over a sample, or for a shared picture', () => {
  const base = { choice: ALL, viewer: A, holdings: [homeA] };
  for (const off of [{ viewer: null }, { viewer: '' }, { mode: 'spectate' }, { mode: 'practice' }, { showAll: true }, { sample: true }, { shared: true }]) {
    const v = COS.cosmeticsView({ ...base, ...off });
    assert.equal(v, COS.NO_COSMETICS, JSON.stringify(off));
    assert.equal(v.village(homeA), null); assert.equal(v.banner(homeA), null); assert.equal(v.host(['11'], new Set(['11'])), null); assert.equal(v.card(homeA), null);
  }
  assert.equal(COS.cosmeticsView({ choice: null, viewer: A, holdings: [homeA] }), COS.NO_COSMETICS, 'nothing chosen');
  assert.equal(COS.cosmeticsView({ choice: { village: 'crown-of-gold' }, viewer: A, holdings: [homeA] }), COS.NO_COSMETICS, 'a look this build does not know');
  assert.equal(COS.cosmeticsView(), COS.NO_COSMETICS);
});

test('the store: this browser only, under the world and the viewer; unknown looks and unreadable text are "none"', () => {
  const st = browser();
  const kA = COS.cosKey(WORLD, A), kB = COS.cosKey(WORLD, B);
  assert.notEqual(kA, kB);
  assert.ok(kA.startsWith(COS.COS_PREFIX) && kA.endsWith(`:${A}`) && kA.includes('localnet:Prog1111:3'));
  assert.notEqual(kA, COS.cosKey({ ...WORLD, seasonId: 4 }, A), 'another world: another choice');
  assert.deepEqual(COS.saveCosmetics(st, kA, ALL), { v: 1, ...ALL });
  assert.deepEqual(COS.loadCosmetics(st, kA), { v: 1, ...ALL });
  assert.deepEqual(COS.loadCosmetics(st, kB), COS.COS_DEFAULTS, 'the second player on this device has none of the first\'s');
  assert.deepEqual([...st.m.keys()], [kA], 'one key, the viewer\'s own');
  assert.deepEqual(Object.keys(JSON.parse(st.m.get(kA))).sort(), ['banner', 'host', 'v', 'village'], 'the names of three looks and a version: no address, no village, no key');
  assert.deepEqual(COS.saveCosmetics(st, kA, { village: 'no-such-look', host: null }), { v: 1, village: null, host: null, banner: 'gilt' });
  st.m.set(kB, '{not json');
  assert.deepEqual(COS.loadCosmetics(st, kB), COS.COS_DEFAULTS);
  assert.deepEqual(COS.loadCosmetics(st, null), COS.COS_DEFAULTS);
  // the catalogue is all there is: three slots, free looks, nothing priced
  assert.deepEqual(Object.keys(COS.COSMETICS), [...COS.COSMETIC_SLOTS]);
  assert.ok(COS.COSMETIC_SLOTS.every(s => COS.COSMETICS[s].length >= 1 && COS.COSMETICS[s].every(x => typeof x === 'string')));
});

test('the page\'s view: player A sees A\'s looks; player B on the SAME device (A\'s choice still stored) sees none, on A\'s village or B\'s own', () => {
  const st = browser();
  const a = page(st, A, [homeA]);
  assert.equal(COS.cosmeticsNow().village(homeA), null, 'nothing chosen yet');
  assert.deepEqual(a.choose('village', 'lanterns'), { v: 1, village: 'lanterns', host: null, banner: null });
  a.choose('host', 'plume'); a.choose('banner', 'gilt');
  assert.equal(COS.cosmeticsNow().village(homeA), 'lanterns');
  assert.equal(COS.cosmeticsNow().banner(homeA), 'gilt');
  assert.equal(COS.cosmeticsNow().host(['5'], new Set(['5'])), 'plume');
  assert.equal(COS.cosmeticsNow().village(homeB), null, 'B\'s village on A\'s page: the default look');
  assert.equal(COS.cosmeticsNow({ shared: true }), COS.NO_COSMETICS, 'a picture made to be shown to others');
  assert.deepEqual(COS.cosmeticsPicker(), { v: 1, ...ALL });
  assert.equal(a.choose('village', 'crown-of-gold').village, null, 'an unknown look is "none"');
  assert.equal(a.choose('crown', 'lanterns'), null, 'an unknown slot stores nothing');
  a.choose('village', 'lanterns');
  // the same browser, now played as B (A's key still lies in the storage)
  page(st, B, [homeB]);
  assert.ok(st.m.has(COS.cosKey(WORLD, A)));
  assert.equal(COS.cosmeticsNow(), COS.NO_COSMETICS);
  assert.equal(COS.cosmeticsNow().village(homeA), null);
  assert.equal(COS.cosmeticsNow().village(homeB), null);
  assert.deepEqual(COS.cosmeticsPicker(), COS.COS_DEFAULTS, 'B\'s picker starts empty');
  // a page with nobody to choose for: no picker, no looks, and a press stores nothing
  for (const extra of [{ mode: 'spectate' }, { showAll: true }, { sample: true }]) {
    const p = page(st, A, [homeA], extra);
    assert.equal(COS.cosmeticsNow(), COS.NO_COSMETICS, JSON.stringify(extra));
    assert.equal(COS.cosmeticsPicker(), null);
    assert.equal(p.choose('village', 'garland'), null);
  }
  const nobody = page(st, null, []);
  assert.equal(COS.cosmeticsNow(), COS.NO_COSMETICS); assert.equal(COS.cosmeticsPicker(), null); assert.equal(nobody.choose('village', 'garland'), null);
  assert.deepEqual(JSON.parse(st.m.get(COS.cosKey(WORLD, A))), { v: 1, ...ALL }, 'A\'s stored choice is untouched by all of that');
  // a page that never installs a view (the spectate page, the council page, a test) has none
  COS.installCosmetics({});
  assert.equal(COS.cosmeticsNow(), COS.NO_COSMETICS);
  // a page whose facts cannot be read has none
  COS.installCosmetics({ storage: st, read: () => { throw new Error('unread'); } });
  assert.equal(COS.cosmeticsNow(), COS.NO_COSMETICS);
});

const tile = (o = {}) => { const h = tileHex(2, 0, o.idx ?? 7), c = project(h.q, h.r); return { p: 2, pq: 0, idx: 7, x: c.x, y: c.y, state: 1, owner: 0, site: 0, tier: 1, lv: 3, garrison: 300, ...o }; };
/** One frame's name plates as a client draws them: `hero` is that client's own village's tile index. */
function plates(hero) {
  const tiles = [tile({ idx: 7, site: 0, hero: hero === 7 }), tile({ idx: 20, site: 1, owner: 0, hero: hero === 20, x: tile().x + 400 }), tile({ idx: 45, site: 2, owner: 4, x: tile().x - 400 })];
  const g = recorder();
  assert.equal(PLATES.paintPlates(g, { tiles, zoom: 1.3 }), 3);
  return g.calls;
}

test('the map\'s name plates: A\'s client draws A\'s look on A\'s plate only; B\'s client — A\'s choice in the same storage — draws every plate as the default', () => {
  const plainA = plates(7), plainB = plates(20);
  const st = browser();
  const a = page(st, A, [homeA]);
  a.choose('banner', 'gilt'); a.choose('village', 'garland'); a.choose('host', 'pennon');
  const onA = plates(7);
  assert.ok(onA.length > plainA.length, 'A\'s own plate carries the gilt edge');
  // what was added is one stretch of calls (the look, after A's own plate); every other call is the default picture's
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  let pre = 0; while (pre < plainA.length && same(onA[pre], plainA[pre])) pre++;
  let post = 0; while (post < plainA.length && same(onA[onA.length - 1 - post], plainA[plainA.length - 1 - post])) post++;
  assert.ok(pre + post >= plainA.length, 'the default picture, whole, with one stretch of calls laid in');
  const added = onA.slice(Math.min(pre, plainA.length - post), onA.length - post);
  assert.ok(added.some(c => c[0] === 'strokeRect'), 'the gilt edge is a stroked frame');
  assert.equal(onA.filter(c => c[0] === 'strokeRect').length - plainA.filter(c => c[0] === 'strokeRect').length, 2, 'one plate, two strokes: not three plates');
  // B's client: the same device even, A's key still stored. Its own village is the hero; A's is another village.
  page(st, B, [homeB]);
  assert.deepEqual(plates(20), plainB, 'B\'s client: every plate — A\'s too — is the default picture, call for call');
  // B with a choice of B's own never dresses A's plate
  const b = page(st, B, [homeB]); b.choose('banner', 'laurel');
  const onB = plates(20);
  assert.ok(onB.length > plainB.length);
  assert.equal(onB.filter(c => c[0] === 'strokeRect').length, plainB.filter(c => c[0] === 'strokeRect').length, 'no gilt frame anywhere on B\'s page');
  // a spectator, the whole-map view, a page with no wallet: the default picture, call for call
  page(st, A, [homeA], { mode: 'spectate' }); assert.deepEqual(plates(7), plainA);
  page(st, A, [homeA], { showAll: true }); assert.deepEqual(plates(7), plainA);
  page(st, null, []); assert.deepEqual(plates(7), plainA);
  // a tile the map marks as the viewer's (`hero`) that is NOT among the viewer's holdings gets nothing: the gate asks the holdings
  page(st, A, [{ p: 9, q: 9, tile: 1 }]); assert.deepEqual(plates(7), plainA);
});

test('the pictures: a look outside the catalogue paints nothing; each look of the catalogue paints something', () => {
  for (const [fn, slot, args] of [[COS.paintVillageCosmetic, 'village', [0, 0, 40]], [COS.paintHostCosmetic, 'host', [0, 0, 20]]]) {
    for (const look of COS.COSMETICS[slot]) { const g = recorder(); assert.equal(fn(g, ...args, look), true); assert.ok(g.calls.length > 4); }
    for (const look of [null, undefined, 'gilt-crown', '']) { const g = recorder(); assert.equal(fn(g, ...args, look), false); assert.equal(g.calls.length, 0); }
  }
  for (const look of COS.COSMETICS.banner) { const g = recorder(); assert.equal(COS.paintBannerCosmetic(g, { x: 0, y: 0, w: 80, h: 20 }, look), true); assert.ok(g.calls.length > 4); }
  for (const look of [null, 'lanterns']) { const g = recorder(); assert.equal(COS.paintBannerCosmetic(g, { x: 0, y: 0, w: 80, h: 20 }, look), false); assert.equal(g.calls.length, 0); }
  { const g = recorder(); assert.equal(COS.paintBannerCosmetic(g, null, 'gilt'), false); assert.equal(g.calls.length, 0); }
});

test('the looks card: on the viewer\'s own village screen only, every slot with "none" and its looks, said to be seen by you alone, nothing priced; English for every word', () => {
  assert.equal(String(CARD.render(null)), '', 'nobody to choose for: no card');
  assert.equal(String(CARD.render()), '', 'a page without a view: no card');
  const h = String(CARD.render({ v: 1, village: 'lanterns', host: null, banner: 'gilt' }));
  assert.match(h, /data-cosmetics="own"/);
  for (const slot of COS.COSMETIC_SLOTS) {
    assert.ok(h.includes(`data-act="cosmetic" data-slot="${slot}" data-look=""`), `${slot}: none`);
    for (const look of COS.COSMETICS[slot]) assert.ok(h.includes(`data-act="cosmetic" data-slot="${slot}" data-look="${look}"`), `${slot}: ${look}`);
  }
  assert.equal((h.match(/aria-pressed="true"/g) ?? []).length, 3, 'one pressed in each slot');
  assert.match(h, /data-slot="village" data-look="lanterns" aria-pressed="true"/);
  assert.match(h, /data-slot="host" data-look="" aria-pressed="true"/);
  assert.match(h, /data-slot="banner" data-look="gilt" aria-pressed="true"/);
  // (ui-trim-1217, owner r0ze 2026-12-17: the card no longer repeats it in a sentence — 「ここで選んだ飾りは…」 is gone; the fold's
  //  own title, 「飾り（あなたにだけ見えます）」, says it: cosmetics.mjs renderCosmetics, checked below)
  assert.ok(!h.includes('ほかのプレイヤーの画面には出ません') && !h.includes('ここで選んだ飾りは'));
  assert.match(read('permutation-server/web/frontier/screens/cosmetics.mjs'), /L`飾り（あなたにだけ見えます）`/);
  assert.ok(!/SOL|USDC|購入|買|円|¥|\$/.test(h.replace(/<[^>]+>/g, ' ')), 'no price, no shop');
  setLang('en');
  const e = String(CARD.render({ v: 1, village: 'garland', host: 'pennon', banner: 'laurel' })).replace(/<[^>]+>/g, ' ');
  assert.ok(!/[぀-ヿ一-鿿]/.test(e), `no Japanese left: ${e}`);
  assert.doesNotMatch(e, /No other player(&#39;|')s screen shows it/);
  for (const k of ['飾り（あなたにだけ見えます）', '村の飾り', '軍勢の飾り', '名札の飾り', 'ちょうちん', '旗飾り', '羽飾り', '小旗', '金縁', '月桂']) assert.ok(EN[k], k);
});

test('the looks card: the chosen look and the others are readable — WCAG AA 4.5:1 for the button text, and no rule of the card repaints a pressed button (verify-pr556 F1: cream on pale teal, 1.38:1)', () => {
  const css = read('permutation-server/web/frontier/frontier.css');
  const hex = c => { const m = /^#([0-9a-f]{6})$/i.exec(c); assert.ok(m, `a plain hex colour: ${c}`); return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)); };
  const lum = rgb => { const [r, g, b] = rgb.map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const over = (top, alpha, under) => top.map((v, i) => v * alpha + under[i] * (1 - alpha));
  const token = name => { const m = new RegExp(`${name}:\\s*(#[0-9a-f]{6})\\b`, 'i').exec(css); assert.ok(m, name); return m[1]; };
  // the pressed button: one rule for every row of choices, its text on both ends of its own fill
  const pressed = css.split('\n').filter(l => /^\.seg-btn\[aria-pressed="true"\]\s*\{/.test(l));
  assert.equal(pressed.length, 1, 'one pressed rule');
  const fill = /background:\s*linear-gradient\(180deg,\s*(#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/i.exec(pressed[0]);
  const ink = /[;{]\s*color:\s*(#[0-9a-f]{6})/i.exec(pressed[0]);
  assert.ok(fill && ink, 'the pressed rule names its fill and its text colour together');
  for (const stop of [fill[1], fill[2]]) assert.ok(contrast(hex(ink[1]), hex(stop)) >= 4.5, `pressed text on ${stop}: ${contrast(hex(ink[1]), hex(stop)).toFixed(2)}`);
  // the card leaves the pressed button alone: a fill without its text colour is what made it unreadable
  for (const l of css.split('\n')) if (/\.cos-card\b[^{]*\[aria-pressed/.test(l)) assert.fail(`the looks card repaints a pressed button: ${l.trim()}`);
  assert.ok(contrast(hex(ink[1]), over([31, 111, 103], 0.2, hex(token('--card')))) < 1.5, 'what it had: cream on pale teal');
  // the buttons not chosen: ink on the row's fill (white at .45 over the card), at rest, under the pointer and while held
  const base = css.split('\n').find(l => /^\.seg-btn\s*\{/.test(l));
  assert.match(base, /color:\s*var\(--ink\)/);
  const rest = over([255, 255, 255], 0.45, hex(token('--card')));
  const tint = sel => { const m = new RegExp(`^\\.seg-btn:${sel} \\{ background: rgba\\((\\d+),(\\d+),(\\d+),(\\.\\d+)\\)`, 'm').exec(css); assert.ok(m, sel); return over([+m[1], +m[2], +m[3]], +m[4], rest); };
  for (const [what, bg] of [['rest', rest], ['hover', tint('hover')], ['active', tint('active')]]) assert.ok(contrast(hex(token('--ink')), bg) >= 4.5, `${what}: ${contrast(hex(token('--ink')), bg).toFixed(2)}`);
  // the same markup in both languages: the card adds no colour of its own to any button
  for (const lang of ['ja', 'en']) { setLang(lang); const h = String(CARD.render({ v: 1, village: 'lanterns', host: null, banner: 'gilt' })); assert.ok(!/style=/.test(h), `${lang}: no inline colour`); assert.equal((h.match(/class="seg-btn"/g) ?? []).length, 9, `${lang}: nine plain buttons`); }
});

test('the chronicle: byte for byte the same with a viewer\'s looks on as with none (it never carries a look, the viewer\'s own lines included)', () => {
  const rec = (seq, record) => ({ seq: String(seq), record });
  const LOG = [
    rec(1, { name: 'PROVINCE_OPEN', p: 0, q: 1, bell: 70, site_count: 3 }),
    rec(2, { name: 'DEPART', host_id: 5n, origin_p: 2, origin_q: 0, origin_tile: 7, arrive_bell: 73, bell: 71 }),
    rec(3, { name: 'CLASH', p: 2, q: 0, bell: 76, engagements: 2 }),
    rec(7, { name: 'HOME_PLACED', p: 2, q: 0, site: 0, citizen_tag: 9n, bell: 75 }),
  ];
  const FS = () => ({ chronicle: LOG, chronicleRead: { ok: true }, demoCastles: [], holdings: [{ ...homeA, site: 0 }], citizen: { faction: 0 }, mode: 'play' });
  const plain = String(CHRON.render(FS()));
  const st = browser();
  const a = page(st, A, [homeA]); for (const [s, l] of Object.entries(ALL)) a.choose(s, l);
  assert.equal(COS.cosmeticsNow().on, true);
  assert.equal(String(CHRON.render(FS())), plain);
  assert.ok(!/cosmetic|lanterns|plume|gilt/.test(plain));
});

test('the source: only the listed files name the cosmetics; chronicle, inspect card, result panel, replays, chat, orders and every server know nothing of them', () => {
  // (the map's two painters, the page that installs the view, the viewer's own village screen and its card)
  const allowed = new Set(['frontier/fcosmetics.mjs', 'frontier/app.mjs', 'frontier/map/sprites.mjs', 'frontier/map/plates.mjs', 'frontier/screens/cosmetics.mjs', 'frontier/screens/holding.mjs', 'frontier/frontier.css', 'lang/en-frontier-play.mjs']);
  const word = /cosmetic|ps-fcos/i;
  const hits = walk(WEB).filter(f => word.test(readFileSync(f, 'utf8'))).map(f => relative(WEB, f)).sort();
  assert.deepEqual(hits.filter(f => !allowed.has(f)), [], 'a file outside the list names the cosmetics');
  for (const f of ['frontier/fcosmetics.mjs', 'frontier/app.mjs', 'frontier/map/sprites.mjs', 'frontier/map/plates.mjs', 'frontier/screens/cosmetics.mjs', 'frontier/screens/holding.mjs']) assert.ok(hits.includes(f), f);
  // the storage key's prefix is written in one file
  assert.deepEqual(walk(WEB).filter(f => readFileSync(f, 'utf8').includes('ps-fcos')).map(f => relative(WEB, f)), ['frontier/fcosmetics.mjs']);
  // everything that answers other players, or draws others: the gateway and relay, the herald, the chain programs,
  // the walletless demo's own sources (its result panel is demo/src/goalhud.mjs), the AI residents
  // (ai-marketplace-p1, owner decision 4 of 2026-12-11 00:36: the map keeps Q3 (a) AND a new public showcase, the
  //  戦績ホール, shows the looks a General's creator chose FOR THE HALL in the arena register — never the map's stored
  //  choice: the hall reads the look catalogue only, no storage key, no viewer, nothing the map paints)
  const HALL = 'permutation-gateway/src/frontier/arena/hall.mjs';
  for (const dir of ['permutation-gateway/src', 'permutation-gateway/demo/src', 'permutation-gateway/citizens', 'permutation-gateway/mcp', 'permutation-server/src', 'permutation-frontier/src', 'frontier-abi', 'workstreams/13-citizens/resident']) {
    const bad = walk(join(ROOT, dir)).filter(f => word.test(readFileSync(f, 'utf8'))).map(f => relative(ROOT, f)).filter(f => f !== HALL);
    assert.deepEqual(bad, [], `${dir} names the cosmetics`);
  }
  const hall = read(HALL);
  assert.match(hall, /^import \{ COSMETICS, COSMETIC_SLOTS \} from '\.\.\/\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/fcosmetics\.mjs';$/m, 'the hall reads the catalogue only');
  for (const x of ['cosmeticsView', 'cosmeticsNow', 'cosKey', 'COS_PREFIX', 'localStorage']) assert.ok(!hall.includes(x), `the hall does not touch ${x}`);
  // the gate's file asks nothing of the world outside: no import at all, no network, no message, no address bar, no cookie
  const code = read('permutation-server/web/frontier/fcosmetics.mjs').split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  assert.ok(!/^\s*import\b|\bimport\s*\(/m.test(code), 'no import');
  for (const api of ['fetch', 'WebSocket', 'XMLHttpRequest', 'sendBeacon', 'postMessage', 'BroadcastChannel', 'EventSource', 'location', 'cookie', 'sessionStorage', 'indexedDB', 'navigator', 'document']) assert.ok(!new RegExp(`\\b${api}\\b`).test(code), api);
  assert.equal((code.match(/localStorage/g) ?? []).length, 2, 'localStorage: one read, one write');
  // the painters are called only behind an answer of the gate
  const calls = (rel, re) => read(rel).split('\n').filter(l => re.test(l) && !/^\s*import\b/.test(l));
  const sprites = 'permutation-server/web/frontier/map/sprites.mjs', platesSrc = 'permutation-server/web/frontier/map/plates.mjs';
  const vil = calls(sprites, /paintVillageCosmetic\(/), host = calls(sprites, /paintHostCosmetic\(/), ban = calls(platesSrc, /paintBannerCosmetic\(/);
  assert.equal(vil.length, 1); assert.match(vil[0], /^\s*if \(look\) raise\(cx, cy, \(\) => paintVillageCosmetic\(g, cx, cy, U, look\)\);$/);
  assert.equal(host.length, 2); for (const l of host) assert.match(l, /if \(hostLook\) standing\((ctx|sg), up\?\.\(tok\.x, tok\.y\) \?\? null, tok\.x, tok\.y, \(\) => paintHostCosmetic\(\1, tok\.x, tok\.y, hs, hostLook\)\);/);
  assert.equal(ban.length, 1); assert.match(ban[0], /^\s*if \(look\) upright\(g, u\.x, u\.y, \(\) => paintBannerCosmetic\(g, plateAt\.get\(key\(u\)\), look, \{ k \}\)\);$/);
  assert.ok(read(sprites).includes('const look = cosmeticsNow().village(t);'));
  assert.ok(read(sprites).includes('const hostLook = tok.character ? null : cosmeticsNow().host(tok.hosts, ownHosts);'));
  assert.ok(read(platesSrc).includes('const look = cosmeticsNow().banner(u);'));
  // no painter outside those two files, and the page's action stores through the gate's own `choose`
  for (const f of walk(WEB)) { const rel = relative(WEB, f); if (rel === 'frontier/fcosmetics.mjs' || rel === 'frontier/map/sprites.mjs' || rel === 'frontier/map/plates.mjs') continue; assert.ok(!/paint(Village|Host|Banner)Cosmetic/.test(readFileSync(f, 'utf8')), rel); }
  const app = read('permutation-server/web/frontier/app.mjs');
  assert.ok(app.includes("const sc = scope(), viewer = FS.resident?.asset ?? FS.wallet?.address ?? null;"), 'the viewer is the address the page plays as');
  assert.ok(app.includes('return { key: sc && viewer ? cosKey(sc, viewer) : null, viewer, holdings: FS.holdings, mode: FS.mode, showAll: !!FS.view?.showAll };'));
  assert.ok(app.includes("if (cosmetics.choose(d.slot, look)) invalidate('panel', 'map');"));
  // the other pages (spectate, council, practice, agent) never install a view
  for (const f of walk(WEB)) { const rel = relative(WEB, f); if (rel !== 'frontier/app.mjs' && rel !== 'frontier/fcosmetics.mjs') assert.ok(!/installCosmetics\(/.test(readFileSync(f, 'utf8')), rel); }
});
