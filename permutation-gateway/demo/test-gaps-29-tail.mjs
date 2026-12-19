#!/usr/bin/env node
// test-gaps-29 (#418 fix-loop45, loop-play45 nit-1, verify-fl45): a rival's race warning told the moment the turn changes —
// when the page's copy of the player's own province is still a turn behind and every host reads as settling — gets
// "Your hosts can march again from turn N." / 「あなたの軍勢はターン N からまた進軍できます。」 a moment later, in the SAME
// notice, on screen.
//
//   node test-gaps-29-tail.mjs --dir dist-pages [--origin https://r0ze998.github.io --prefix /wylls/]
//
// #418's tests (and test-gaps-29's node test) drive startGoalHud with hand-run polls on a stand-in document. Here the page
// is the BUILT game page (dist/frontier/index.html, its CSS) with every <script> removed — the page's app never runs:
// nothing is signed, no key, no wallet, no socket (as test-gaps-18-goal.mjs). One module starts the real goal card
// (goalhud.mjs startGoalHud, its own 700 ms poll on the page's real timers) from the repo's sources, routed read-only,
// with a page state FS of the player's village and four resting hosts (web-frontier-fix-loop45.test.mjs's), and draws
// the toasts with the page's own renderer (hud/feed.mjs renderToasts) into #feed whenever the card asks for the panel
// (and on a 250 ms tick, as the page's HUD tick redraws them).
//   T  the turn changes (a rival takes its 2nd flag castle) with the province a turn behind: one toast, the warning, no
//      tail; still none while the province lags (≥ 2 polls); the province catches up → within 2.5 s the SAME toast
//      (data-id) ends with the tail, the turn the hosts' records give (129), in the page's language; one toast; its
//      arrival time unchanged; the tail once.
//   R  a host READY at the turn change: the warning as before, never a tail, never rewritten.
//   N  Play again while a tail waits: the old world's notice keeps its words.
// EN 390x844 phone + JA 1440x900. Only GET to the site; nothing signed, nothing stored. Muted (scripts/browser/muted.mjs).
import { chromium } from 'playwright-core';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
} });
const fails = [];
let oks = 0;
const check = (ok, what) => { if (ok) { oks++; console.log(`ok   ${what}`); } else { console.log(`FAIL ${what}`); fails.push(what); } };
const D = resolve(opt.dir) + sep, REPO = fileURLToPath(new URL('../../', import.meta.url));
const SRC_OK = ['permutation-gateway/demo/src/', 'permutation-server/web/', 'permutation-gateway/screens/demoeconomy.mjs', 'permutation-gateway/screens/demogoal.mjs', 'permutation-gateway/screens/rules.mjs', 'permutation-gateway/screens/demowin.mjs', 'permutation-gateway/screens/demopot.mjs'];   // (fix-450: goalhud.mjs reads the science rate from rules.mjs and NATION_PATHS from demowin.mjs, #450)   // (fix-loop40 #389: goalhud.mjs reads progressOf from demogoal.mjs, pure; as test-gaps-16/18/19)   // (Pot PR 1: goalhud.mjs's pothud.mjs reads USDC_UNIT from demopot.mjs — pure, no imports)
const o = new URL(opt.origin).origin, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const FIXTURE = `${pre}frontier/test-gaps-29-tail.html`, BOOT = `${pre}__tg29/boot.mjs`, SRC = `${pre}__src/`;
const REST = { en: 'Your hosts can march again from turn 129.', ja: 'あなたの軍勢はターン 129 からまた進軍できます。' };
const TAIL = { en: /march again from turn/, ja: /からまた進軍できます/ };
const SEASON = /season|シーズン/i;

const shell = (await readFile(join(D, 'frontier', 'index.html'), 'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  .replace(/<style id="demo-cover-css">[\s\S]*?<\/style>/, '').replace(/<div id="demo-cover"[\s\S]*?<\/p><\/div>/, '');
check(shell.includes('id="feed"') && !/<script/i.test(shell), 'the built game page, with no script left in the copy');
const page = lang => shell.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`).replace('</body>', `<script type="module" src="${BOOT}"></script></body>`);
// The page state and the goal records: web-frontier-fix-loop45.test.mjs's shapes (the player's village at province 2,0;
// four hosts resting till 129 / 151 / 153 / 179; a rival, nation 3, racing to 3 flag castles).
const boot = lang => `
const { setLang } = await import('${SRC}permutation-server/web/lang.mjs');
setLang('${lang}');
const { baseProduction } = await import('${SRC}permutation-server/web/frontier/fland.mjs');
const { hostId } = await import('${SRC}permutation-server/web/frontier/faddr.mjs');
const { renderToasts } = await import('${SRC}permutation-server/web/frontier/hud/feed.mjs');
const MILLI = 1000n, STORES = [81, 630, 420, 45, 0, 155, 0, 0], RATES = [40, 30, 20, 15, 0, 15, 5, 0];
const store = (n, r) => ({ value: BigInt(n) * MILLI, rate: BigInt(r) * MILLI, cap: 100000n * MILLI, t0: 1000n, frac: 0n });
const H = { p: 2, q: 0, site: 1, gen: 0, tile: 20, state: 2, tier: 0, flags: 0, faction: 0,
  production: baseProduction(0).map((v, i) => (i === 0 ? v + 12000n : v)), reserve: Array(8).fill(0), queue: [], transit: [{ state: 0 }], stores: STORES.map((n, i) => store(n, RATES[i])) };
const host = (seq, extra = {}) => ({ id: hostId({ ...H, seq }), unit: 0, state: 1, faction: 0, tile: 20, troops: 226000, readyBell: 10, staminaValue: 120, staminaBell: 10, pendOp: 0, fromBell: 10, ...extra });
const RESTING = [host(1, { staminaValue: 62, staminaBell: 117 }), host(2, { staminaValue: 40, staminaBell: 117 }), host(3, { staminaValue: 38, staminaBell: 117 }), host(4, { staminaValue: 12, staminaBell: 117 })];
const PCASTLES = [{ nation: 0, p: 1, q: 0, tile: 30, holder: 0 }, { nation: 1, p: 0, q: 1, tile: 30, holder: 1 }, { nation: 2, p: -1, q: 1, tile: 30, holder: 2 }];
const prov = { p: 2, q: 0, entries: RESTING, resolvedNext: 117 };
const FS = { mode: 'play', sample: { territory: { mode: 'arrival-control', authority: 'local-preview' }, landClaim: true, camps: [], demo: {}, goal: { kind: 'flag-castles', need: 3, holdBells: 20, castles: PCASTLES } },
  season: { programVersion: 2 }, citizen: { faction: 0, explores: 0, arrivals: 1 }, holdings: [H], land: { stage: 'final' },
  provinces: new Map([['2,0', { province: prov }]]), nowBell: 117, chain: { now: () => 1000 }, ui: { dismissed: [] }, ownLand: { player: { tiles: 0 } }, demoOutlook: null, feed: [] };
const rec = ({ turn, captured, posted = 40, result = null }) => ({
  v: 1, kind: 'demo-goal', rules: { holdBells: 20, perNation: 1, lateEvery: 5 }, need: 3, turn, turnSecs: 12, posted, player: 0,
  castles: PCASTLES.map(c => ({ ...c, since: 0 })), progress: [{ nation: 3, captured, capturedLong: 1, reachAt: null, castles: [] }],
  leader: 3, nextWave: 125, waveTroops: 400, late: false, result, science: null, favours: ['castles', 'castles', 'castles', 'castles', 'castles', 'castles'] });
const S = globalThis.__tg29 = { FS, polls: 0, ready: false, draws: 0, rec: rec({ turn: 117, captured: 1 }) };
let live = { goal: () => { S.polls++; return S.rec; }, records: () => [] };
globalThis.__wyllsDemo = { world: async () => live, section: { get: () => null, set: () => {} } };
const draw = () => { S.draws++; const el = document.getElementById('feed'); if (el) el.innerHTML = renderToasts(FS.feed).map(String).join(''); };
S.turn = (bell, captured, behind) => { FS.nowBell = bell; prov.resolvedNext = behind ? bell - 2 : bell; S.rec = rec({ turn: bell, captured }); };
S.settle = () => { prov.resolvedNext = FS.nowBell; };
S.ready = () => { prov.entries = [host(1), ...RESTING.slice(1)]; };
S.newWorld = () => { live = { goal: () => { S.polls++; return S.rec; }, records: () => [] }; FS.nowBell += 1; prov.resolvedNext = FS.nowBell; S.rec = rec({ turn: FS.nowBell, captured: 0, posted: 90 }); };
const { startGoalHud } = await import('${SRC}permutation-gateway/demo/src/goalhud.mjs');
startGoalHud(document, { FS, invalidate: (...p) => { if (p.includes('panel')) draw(); }, read: async () => null });
setInterval(draw, 250);
S.started = true;
`;

const off = [], nonGet = [];
const browser = await chromium.launch(muted());
async function open({ w, h, touch, lang }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1, locale: lang === 'ja' ? 'ja-JP' : 'en-US', serviceWorkers: 'block' });
  await ctx.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (r.request().method() !== 'GET') { nonGet.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
    if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) off.push(u.href); return r.abort('blockedbyclient'); }
    if (u.pathname === FIXTURE) return r.fulfill({ status: 200, contentType: 'text/html', body: page(lang) });
    if (u.pathname === BOOT) return r.fulfill({ status: 200, contentType: 'text/javascript', body: boot(lang) });
    if (u.pathname.startsWith(SRC)) {
      const rel = decodeURIComponent(u.pathname.slice(SRC.length)), full = normalize(join(REPO, rel));
      if (full.startsWith(REPO) && SRC_OK.some(d => full.startsWith(join(REPO, d))) && full.endsWith('.mjs') && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: 'text/javascript', body: await readFile(full) });
      off.push(`(outside the allowed sources) ${u.pathname}`);
      return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
    }
    const rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null, full = rel === null ? null : normalize(join(D, rel));
    if (full && full.startsWith(D) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
    return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
  });
  await ctx.addInitScript(() => {
    globalThis.__tg29signs = 0; globalThis.__tg29stored = 0;
    const S = globalThis.SubtleCrypto?.prototype;
    if (S?.sign) { const sign = S.sign; S.sign = function (...a) { globalThis.__tg29signs++; return sign.apply(this, a); }; }
    for (const k of ['localStorage', 'sessionStorage']) { try { const st = globalThis[k], set = st.setItem.bind(st); st.setItem = (a, b) => { globalThis.__tg29stored++; return set(a, b); }; } catch { /* none */ } }
  });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(`${o}${FIXTURE}`, { waitUntil: 'load' });
  await p.waitForFunction(() => globalThis.__tg29?.started === true, null, { timeout: 15_000 });
  return { ctx, p, errors };
}
/** Wait for `n` more of the card's own polls (its real 700 ms timer). */
const polls = async (p, n) => { const k = await p.evaluate(() => globalThis.__tg29.polls); await p.waitForFunction(([k, n]) => globalThis.__tg29.polls >= k + n, [k, n], { timeout: 10_000 }); await p.waitForTimeout(300); };
const toasts = p => p.evaluate(() => [...document.querySelectorAll('#feed .toast')].map(t => { const r = t.getBoundingClientRect(); return { id: t.querySelector('[data-id]')?.dataset.id ?? null, text: t.querySelector('.toast-text')?.textContent ?? '', shown: r.width > 0 && r.height > 0 }; }));
const feed = p => p.evaluate(() => globalThis.__tg29.FS.feed.map(x => ({ id: x.id, at: x.at, en: x.words?.en, ja: x.words?.ja, text: x.text, over: !!x.over })));
async function finish({ ctx, p, errors }, tag) {
  const s = await p.evaluate(() => [globalThis.__tg29signs, globalThis.__tg29stored]);
  check(s[0] === 0 && s[1] === 0, `${tag} nothing signed (${s[0]}), nothing stored (${s[1]})`);
  check(errors.length === 0, `${tag} no page error ${errors.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

async function race({ lang, w, h, touch }) {
  const tag = `[${lang} ${w}x${h}]`, x = await open({ w, h, touch, lang }), { p } = x;
  await polls(p, 1);
  check((await toasts(p)).length === 0, `${tag} no notice before the race`);
  // T: the turn changes; the rival's 2nd castle; the page's own province still of the turn before
  await p.evaluate(() => globalThis.__tg29.turn(118, 2, true));
  await polls(p, 1);
  let t = await toasts(p), f = await feed(p);
  check(t.length === 1 && t[0].shown && f.length === 1, `${tag} T the warning told at once: one toast on screen (${t.length}, feed ${f.length})`);
  const id = t[0]?.id, at = f[0]?.at;
  check(/Dunmar|ダンマール/.test(t[0]?.text ?? '') && !TAIL[lang].test(t[0]?.text ?? ''), `${tag} T told while the hosts settle: no tail yet "${t[0]?.text}"`);
  await polls(p, 2);
  t = await toasts(p);
  check(t.length === 1 && !TAIL[lang].test(t[0].text), `${tag} T still no tail (no wrong turn) while the province lags`);
  // the province catches up (the same turn)
  const t0 = Date.now();
  await p.evaluate(() => globalThis.__tg29.settle());
  await p.waitForFunction(re => [...document.querySelectorAll('#feed .toast-text')].some(e => new RegExp(re).test(e.textContent)), TAIL[lang].source, { timeout: 2500 }).catch(() => null);
  const ms = Date.now() - t0;
  t = await toasts(p); f = await feed(p);
  check(t.length === 1 && t[0].id === id && f.length === 1 && f[0].id === id, `${tag} T the same toast and notice (${t.map(z => z.id)} / ${id})`);
  check(t[0]?.text.endsWith(REST[lang]) && t[0].shown, `${tag} T the tail, on screen, ${ms} ms after the hosts settled: "${t[0]?.text}"`);
  check(f[0]?.at === at && f[0]?.text === f[0]?.[lang], `${tag} T when it arrived unchanged; the page's language`);
  check((t[0]?.text.split(REST[lang]).length ?? 0) === 2 && !SEASON.test(t[0]?.text ?? ''), `${tag} T the tail once, no season`);
  await polls(p, 2);
  check((await feed(p))[0]?.[lang] === f[0]?.[lang], `${tag} T nothing rewritten after`);
  // N: Play again while a tail waits (a second race in this world, then a new world before the province catches up)
  await p.evaluate(() => { globalThis.__tg29.FS.feed = []; globalThis.__tg29.turn(119, 1, false); });
  await polls(p, 1);
  await p.evaluate(() => globalThis.__tg29.turn(120, 2, true));
  await polls(p, 1);
  // (the rival's count went 1 → 2 again: a near warning of this turn)
  f = await feed(p);
  const told = f.at(-1)?.[lang];
  await p.evaluate(() => globalThis.__tg29.newWorld());
  await polls(p, 3);
  f = await feed(p);
  check(f.length >= 1 && f.at(-1)?.[lang] === told, `${tag} N Play again: the old world's warning keeps its words "${told}"`);
  await finish(x, tag);
  // R: a host ready at the turn change
  const y = await open({ w, h, touch, lang });
  await polls(y.p, 1);
  await y.p.evaluate(() => { globalThis.__tg29.ready(); globalThis.__tg29.turn(118, 2, true); });
  await polls(y.p, 1);
  const r0 = await feed(y.p);
  await y.p.evaluate(() => globalThis.__tg29.settle());
  await polls(y.p, 3);
  const r1 = await feed(y.p), rt = await toasts(y.p);
  check(r0.length === 1 && r1.length === 1 && r1[0][lang] === r0[0][lang] && !TAIL[lang].test(r1[0][lang]) && rt.length === 1, `${tag} R a ready host: the warning as before, never a tail "${r1[0]?.[lang]}"`);
  await finish(y, `${tag} R`);
}

try {
  await race({ lang: 'en', w: 390, h: 844, touch: true });
  await race({ lang: 'ja', w: 1440, h: 900, touch: false });
} finally {
  await browser.close();
}
check(off.length === 0, `no request left the site or the allowed sources (${off.length}) ${off.slice(0, 3).join(' ')}`);
check(nonGet.length === 0, `no request but GET (${nonGet.length})`);
console.log(fails.length ? `\n${fails.length} race-tail check(s) FAILED (${oks} ok)` : `\nall race-tail checks passed (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
