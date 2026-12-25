#!/usr/bin/env node
// Key-free checks of the built walletless demo (CI, every pull request): no browser, no key, no world started.
//   node check.mjs [--dir dist]
// - the one URL (index.html) opens the game page by a relative link, and every game page loads the world before app.mjs
// - nothing in the bundle's pages or world names an absolute path ("/frontier/…") that a path-prefixed host would miss
// - the world bundle names no RPC / devnet / herald endpoint, and has the six-nation and demo switches
// - every game page loads the esbuild page bundle (app.bundle.mjs), not the ~340 module files of app.mjs
// - the size stays small enough for a cold load from a static host: the page bundle's eager part (the entry and the
//   chunks it imports statically) plus the world bundle plus the map changes' files (the map overlay's chunks and
//   demo-mapchanges.js) stay under a budget
// - (demo-ogp) with --site-url (the Pages build): every page a link can land on carries the Open Graph + X card tags in
//   its static HTML, with absolute https URLs under that site, and og:image names the 1200×630 PNG in the bundle
// - (launch lane 9) the terms and the privacy page have no empty blank left: they must not be published with one
import { readFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const { values: opt } = parseArgs({ options: { dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, 'site-url': { type: 'string', default: '' }, 'max-mib': { type: 'string', default: '60' }, 'max-js-kib': { type: 'string', default: '4608' }, 'max-bgm-mib': { type: 'string', default: '32' }, 'arena-walk': { type: 'boolean', default: false } } });
const D = opt.dir;
// >>> firstLoadBudget (test/web-frontier-demo-check-bytes-1223.test.mjs reads the function between these two marks)
// The first-load script against its budget, to the byte: the pass rule is `bytes <= maxKib * 1024` and nothing else. A
// whole-KiB figure hid the headroom (4,607.26 KiB printed "4607 KiB", 4,607.6 KiB would print "4608 KiB" and pass), so
// the line gives two decimals and the bytes left / over. The KiB figure is cut, never rounded, towards the passing side
// under the budget and away from it over the budget: it shows the limit's own figure only at exactly the limit.
function firstLoadBudget(bytes, maxKib) {
  const maxBytes = Number(maxKib) * 1024;
  const ok = bytes <= maxBytes;
  const kib = ((ok ? Math.floor : Math.ceil)(bytes * 100 / 1024) / 100).toFixed(2);
  return { ok, bytes, maxBytes, text: `${kib} KiB / ${maxKib} KiB, ${ok ? `${maxBytes - bytes} B left` : `${bytes - maxBytes} B over`}` };
}
// <<< firstLoadBudget
// >>> emptyBlanks (test/web-frontier-legal-pages.test.mjs reads the function between these two marks)
// What the operator still has to fill in on a page: the names of its <mark data-blank="…">, in their order. Such a text that has lost
// its mark is no answer either ("[to fill in: …]"; the draft note's own "[to fill in] parts" is a word, not a blank). Comments do not
// count: nobody reads them on the page.
function emptyBlanks(html) {
  const shown = html.replace(/<!--[\s\S]*?-->/g, '');
  const names = [...new Set([...shown.matchAll(/data-blank(?:="([^"]*)")?/g)].map(m => m[1] || 'one without a name'))];
  return names.length > 0 ? names : [...shown.matchAll(/［未記入：[^］]*］|\[to fill in: [^\]]*\]/g)].map(m => m[0]);
}
// <<< emptyBlanks
const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };

const index = await readFile(join(D, 'index.html'), 'utf8');
check(/url=frontier\/index\.html/.test(index) && !/(?:href|src|url)=["']?\//.test(index), 'index.html opens frontier/index.html by a relative link');
let notFound = null; try { notFound = await readFile(join(D, '404.html'), 'utf8'); } catch {}
if (notFound !== null) {
  const to = notFound.match(/url=(\/[^"]*)"/)?.[1];
  check(!!to && /^\/(?:[\w.-]+\/)*$/.test(to) && notFound.includes(`href="${to}"`), `404.html sends missing paths to the demo at ${to ?? '(none)'}`);
}
check(await stat(join(D, '.nojekyll')).then(() => true, () => false), '.nojekyll is there (no Jekyll pass on the host)');
const pages = (await readdir(join(D, 'frontier'))).filter(f => f.endsWith('.html'));
for (const f of ['index.html', 'practice.html', 'spectate.html']) {
  const s = await readFile(join(D, 'frontier', f), 'utf8');
  const w = s.indexOf('src="demo-world.js"'), a = s.indexOf('src="app.bundle.mjs"');
  check(w > 0 && a > w, `frontier/${f} loads demo-world.js before app.bundle.mjs`);
  check(!s.includes('src="app.mjs"'), `frontier/${f} does not load the unbundled app.mjs`);
  check(!s.includes('hud/livehud.mjs'), `frontier/${f} does not load the live map's own HUD (hud/livehud.mjs)`);
  check(!s.includes('livemusic.mjs'), `frontier/${f} does not load the live page's music start (livemusic.mjs: the bundle starts the demo's own)`);
  check(!s.includes('devnetnotice.mjs'), `frontier/${f} does not load the live devnet page's test-network notice (devnetnotice.mjs)`);
  check(!/(?:href|src)="\/(?!\/)/.test(s), `frontier/${f} has no root-absolute href/src`);
}
check(pages.length >= 3, `${pages.length} pages in frontier/`);
// (launch lane 9) The terms and the privacy page are drafts with blanks that only the operator can fill in. A merge to main that
// touches the page or the demo publishes this bundle, also when CI is red (pages-demo.yml does not wait for it), but never before
// this file has passed.
for (const f of ['terms.html', 'privacy.html']) {
  const s = await readFile(join(D, 'frontier', f), 'utf8').catch(() => null), empty = s === null ? [] : emptyBlanks(s);
  check(s !== null && empty.length === 0, s === null ? `frontier/${f} is in the bundle (the More sheet links to it)`
    : empty.length > 0 ? `frontier/${f} must not be published yet: the operator still has to fill in ${empty.length} (${empty.join(', ')})`
    : `frontier/${f} has no empty blank`);
}
// (v1-devnet-notice) the live devnet page's notice module, its sheet and its words are not in the demo at all
for (const f of ['frontier/devnetnotice.mjs', 'frontier/devnetnotice.css', 'lang/en-frontier-live.mjs']) check(!(await stat(join(D, f)).then(() => true, () => false)), `${f} is not in the demo (the live devnet page's own)`);
// the page bundle's eager part: the entry and every chunk it imports statically (import "./chunk-….mjs" / from "./chunk-….mjs")
const eager = new Set();
async function follow(f) {
  if (eager.has(f)) return; eager.add(f);
  const src = await readFile(join(D, 'frontier', f), 'utf8');
  for (const m of src.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/(chunk-[A-Z0-9]+\.mjs)["']/g)) await follow(m[1]);
}
await follow('app.bundle.mjs');
let eagerBytes = 0; for (const f of eager) eagerBytes += (await stat(join(D, 'frontier', f))).size;
// (lazy-budget) the BLS12-381 pairing code (sdk/vendor/noble: ~68 KiB, only the wide march seal needs it) stays out of the
// first-load script: a reveal check reads commitWide from seal-wide-commit.mjs, and controller.mjs imports seal-wide.mjs
// dynamically. Its hash-to-curve tag is in no eager file, and in one of the page bundle's dynamic chunks.
{
  const BLS_TAG = 'BLS12381G2_XMD:SHA-256_SSWU_RO_';
  const chunks = (await readdir(join(D, 'frontier'))).filter(f => /^chunk-[A-Z0-9]+\.mjs$/.test(f));
  const has = async f => (await readFile(join(D, 'frontier', f), 'utf8')).includes(BLS_TAG);
  const eagerBls = [], lazyBls = [];
  for (const f of eager) if (await has(f)) eagerBls.push(f);
  for (const f of chunks) if (!eager.has(f) && await has(f)) lazyBls.push(f);
  check(eagerBls.length === 0 && lazyBls.length >= 1, `the BLS12-381 code is in a dynamic chunk, not first-load (eager: ${eagerBls.join(' ') || 'none'}; dynamic: ${lazyBls.join(' ') || 'none'})`);
}
// (verify-pr302) build.mjs rebases each bundled module's import.meta.url to where the module was
// (`new URL("map/sprites.mjs", import.meta.url)`): without it every art, style and worker URL 404s in the browser,
// and nothing above would notice. Every rebased module path must exist next to the bundle.
const bundled = (await readdir(join(D, 'frontier'))).filter(f => /^(?:chunk-[A-Z0-9]+|[\w-]+\.bundle)\.mjs$/.test(f));
const rebased = new Set();
for (const f of bundled) for (const m of (await readFile(join(D, 'frontier', f), 'utf8')).matchAll(/new URL\("([\w./-]+\.mjs)",import\.meta\.url\)/g)) rebased.add(m[1]);
const missing = []; for (const r of rebased) { try { await stat(join(D, 'frontier', r)); } catch { missing.push(r); } }
check(rebased.size >= 10 && rebased.has('map/sprites.mjs') && missing.length === 0, `the page bundle rebases import.meta.url to its modules (${rebased.size} modules${missing.length ? `; missing: ${missing.join(' ')}` : ''})`);
// (test-gaps-9, #307 fix-demo-wallet-p0) the page bundle's config says `dev` on ANY host, the GitHub Pages host
// included: the guest's Dev Wallet is offered only when cfg.dev, and the real config.mjs says dev on loopback hosts only
// (every earlier check ran on 127.0.0.1, where both agree). The bundled config() is found by its signature, run here with
// the real loopback rule for its helper, and asked at the Pages address and elsewhere. No browser, no key.
{
  const LOOPBACK = h => h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.localhost');
  const found = [];
  for (const f of bundled) {
    const s = await readFile(join(D, 'frontier', f), 'utf8');
    for (const m of s.matchAll(/function ([\w$]+)\(([\w$]+)=globalThis\.location,([\w$]+)=globalThis\.document\)\{/g)) {
      let depth = 0, i = m.index + m[0].length - 1;
      for (; i < s.length; i++) { if (s[i] === '{') depth++; else if (s[i] === '}' && --depth === 0) break; }
      const text = s.slice(m.index, i + 1);
      if (text.includes('/gw`') && text.includes('devWallet')) found.push({ f, name: m[1], text });
    }
  }
  let ok = found.length === 1, why = `${found.length} bundled config() found`;
  if (ok) {
    const { name, text } = found[0];
    const helper = text.match(/&&([\w$]+)\([\w$]+\.hostname\)/)?.[1];
    try {
      const config = new Function(helper ?? '_unused', `${text}\nreturn ${name};`)(LOOPBACK);
      const at = href => { const u = new URL(href); return config({ origin: u.origin, hostname: u.hostname, href }, null); };
      const pages = at('https://r0ze998.github.io/wylls/frontier/index.html'), other = at('https://example.org/x/'), loop = at('http://127.0.0.1:8080/');
      const off = at('https://r0ze998.github.io/wylls/?devWallet=off'), remote = at('https://r0ze998.github.io/wylls/?herald=https://evil.example');
      ok = !!helper && pages.dev === true && other.dev === true && loop.dev === true && off.devWallet === false && remote.herald === 'https://r0ze998.github.io' && pages.relay === 'https://r0ze998.github.io/gw';
      why = `in ${found[0].f}: dev at r0ze998.github.io ${pages.dev}, elsewhere ${other.dev}, loopback ${loop.dev}; ?devWallet=off ${off.devWallet}; remote ?herald= kept ${remote.herald}`;
    } catch (e) { ok = false; why = `the bundled config() did not run: ${e.message}`; }
  }
  check(ok, `the page bundle offers the Dev Wallet on any host (#307): ${why}`);
}
// (demo-ogp) link previews: crawlers run no script, so the tags must be in each page's static HTML, with absolute URLs.
{
  const SITE = opt['site-url'];
  const png = await readFile(join(D, 'og-image.png')).catch(() => null);
  const dims = png && png.length > 24 && png.subarray(1, 4).toString() === 'PNG' && png.subarray(12, 16).toString() === 'IHDR' ? [png.readUInt32BE(16), png.readUInt32BE(20)] : null;
  check(!!dims && dims[0] === 1200 && dims[1] === 630 && png.length < 512_000, `og-image.png is a 1200×630 PNG under 500 KB (${dims ? dims.join('×') : 'no PNG'}, ${png ? (png.length / 1024).toFixed(0) : 0} KiB)`);
  const meta = (s, key) => [...s.matchAll(/<meta (?:property|name)="([\w:]+)" content="([^"]*)">/g)].filter(m => m[1] === key).map(m => m[2].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&amp;/g, '&'));
  if (!SITE) check(!index.includes('og:image'), 'no link-preview tags without --site-url (they need the absolute site URL)');
  else {
    let u = null; try { u = new URL(SITE); } catch {}
    check(!!u && u.protocol === 'https:' && SITE.endsWith('/'), `--site-url ${SITE} is an https:// URL ending with "/"`);
    // the base path is used the same way everywhere: the 404 page sends missing paths to the site's own path
    if (notFound !== null) check(notFound.includes(`url=${u?.pathname}"`), `404.html and the link previews use the same base path ${u?.pathname}`);
    const REQUIRED = ['og:title', 'og:description', 'og:image', 'og:url', 'og:type', 'og:image:width', 'og:image:height', 'twitter:card', 'twitter:site', 'twitter:image', 'description'];
    // every top-level page (index.html, 404.html, spectate.html copied from web/, …) and each page under frontier/ (verify-pr338)
    const html = [...(await readdir(D)).filter(f => f.endsWith('.html')), ...pages.map(f => `frontier/${f}`)];
    for (const f of html) {
      const s = await readFile(join(D, f), 'utf8');
      const head = s.slice(0, s.indexOf('</head>'));
      const one = k => { const v = meta(head, k); return v.length === 1 ? v[0] : null; };
      const missing = REQUIRED.filter(k => one(k) === null);
      const img = one('og:image'), tw = one('twitter:image');
      const imgPath = img?.startsWith(SITE) ? img.slice(SITE.length).replace(/[?#].*$/, '') : null;
      const ok = missing.length === 0 && one('og:url') === SITE && one('og:type') === 'website' && one('twitter:card') === 'summary_large_image' && one('twitter:site') === '@wyllsOS'
        && one('og:image:width') === '1200' && one('og:image:height') === '630' && img === tw && imgPath === 'og-image.png'
        && one('og:title').length <= 60 && one('og:description').length <= 160
        && !REQUIRED.some(k => /season/i.test(one(k) ?? ''));
      check(ok, `${f} has the link-preview tags in its static <head> (og:url ${one('og:url')}, og:image ${img}${missing.length ? `; missing or doubled: ${missing.join(' ')}` : ''})`);
      if (imgPath) check(await stat(join(D, imgPath)).then(x => x.isFile(), () => false), `${f}: og:image resolves to ${imgPath} in the bundle`);
    }
  }
}
// (fix-lp76, Q-LP76-2 (a): the retry of the path effects' chunk names the chunk's real file — build.mjs fills the slot of
//  src/pathfx-load.mjs; the named file is a dynamic chunk, not part of the first load)
{
  let slot = 0; const named = new Set();
  for (const f of bundled) {
    const src = await readFile(join(D, 'frontier', f), 'utf8');
    slot += src.split('pathfx-chunk-file-to-be-filled').length - 1;
    for (const m of src.matchAll(/["'`](chunk-[A-Z0-9]+\.mjs)["'`]\s*[,;)]?[^]{0,400}?\?retry=1/g)) named.add(m[1]);
  }
  const one = named.size === 1 ? [...named][0] : null;
  check(slot === 0 && one !== null && bundled.includes(one) && !eager.has(one), `the path effects' retry names its chunk (${[...named].join(' ') || 'none'}; unfilled slots ${slot}; a dynamic chunk, not first-load)`);
}
// (lazy-budget-2) the battle aftermath (fx/aftermath.mjs: the book, the scorch / remains painters) is a dynamic chunk, not
// first-load: fx/stage.mjs installs fx/aftermath-load.mjs, which imports it on idle or at the first battle. The book's
// global (__wyllsAftermath) is in no eager file and in one dynamic chunk, and the loader's retry names that chunk (the
// slot build.mjs fills: ../chunk-….mjs, beside the rebased frontier/fx/ URL)
{
  const MARK = '__wyllsAftermath';
  const chunks = (await readdir(join(D, 'frontier'))).filter(f => /^chunk-[A-Z0-9]+\.mjs$/.test(f));
  const text = async f => readFile(join(D, 'frontier', f), 'utf8');
  const eagerHas = [], lazyHas = []; let slot = 0; const named = new Set();
  for (const f of eager) if ((await text(f)).includes(MARK)) eagerHas.push(f);
  for (const f of chunks) if (!eager.has(f) && (await text(f)).includes(MARK)) lazyHas.push(f);
  for (const f of bundled) {
    const src = await text(f);
    slot += src.split('aftermath-chunk-file-to-be-filled').length - 1;
    for (const m of src.matchAll(/["'`]\.\.\/(chunk-[A-Z0-9]+\.mjs)["'`]/g)) named.add(m[1]);
  }
  check(eagerHas.length === 0 && lazyHas.length === 1, `the battle aftermath is in a dynamic chunk, not first-load (eager: ${eagerHas.join(' ') || 'none'}; dynamic: ${lazyHas.join(' ') || 'none'})`);
  check(slot === 0 && named.size === 1 && lazyHas.includes([...named][0]), `the battle aftermath's retry names its chunk (${[...named].join(' ') || 'none'}; unfilled slots ${slot})`);
}
// (lazy-budget-2) the generated v2 log table's test vectors (sdk/frontier/abi-v2-logs.mjs, ~30 KiB of hex) are in neither
// the page's first load nor the world bundle: flog.mjs reads the vector-free abi-v2-log-kinds.mjs. A vector field name
// of that table is the mark.
{
  const MARK = 'body_without_tail';
  const hits = [];
  for (const f of eager) if ((await readFile(join(D, 'frontier', f), 'utf8')).includes(MARK)) hits.push(f);
  if ((await readFile(join(D, 'frontier', 'demo-world.js'), 'utf8')).includes(MARK)) hits.push('demo-world.js');
  check(hits.length === 0, `the log table's test vectors are not in the first-load script (${hits.join(' ') || 'none'})`);
}
// (first-load-trim) the old server pages' English the game page never asks for (src/langsplit.mjs) is a dynamic chunk, not
// first-load: its mark (src/lang-rest-table.mjs) is in no eager file and in one dynamic chunk, which holds entries (a
// dictionary key of the faction drawers that the Frontier never shows is the sample)
{
  const MARK = '__wyllsLangRest', SAMPLE = '直近{0}ティックに活動したメンバーの過半数が{1}ティック以内に賛成すると解任';
  const chunks = (await readdir(join(D, 'frontier'))).filter(f => /^chunk-[A-Z0-9]+\.mjs$/.test(f));
  const eagerHas = [], lazyHas = [];
  for (const f of eager) if ((await readFile(join(D, 'frontier', f), 'utf8')).includes(MARK)) eagerHas.push(f);
  for (const f of chunks) if (!eager.has(f) && (await readFile(join(D, 'frontier', f), 'utf8')).includes(MARK)) lazyHas.push(f);
  const sampleAt = [];
  for (const f of bundled) if ((await readFile(join(D, 'frontier', f), 'utf8')).includes(SAMPLE)) sampleAt.push(f);
  check(eagerHas.length === 0 && lazyHas.length === 1 && sampleAt.length === 1 && sampleAt[0] === lazyHas[0], `the unused part of the English dictionaries is in a dynamic chunk, not first-load (eager: ${eagerHas.join(' ') || 'none'}; dynamic: ${lazyHas.join(' ') || 'none'}; sample key in ${sampleAt.join(' ') || 'none'})`);
}
const world = await readFile(join(D, 'frontier', 'demo-world.js'), 'utf8');
const worldBytes = (await stat(join(D, 'frontier', 'demo-world.js'))).size;
// (demo-polish-2: the save's world version is filled in by build.mjs — a save is replayed only by the build that wrote it)
check(/worldId:"[0-9a-f]{16}"/.test(world) && !world.includes('demo-world-id-to-be-filled'), 'the world bundle carries its save version (16-hex world id)');
// (ai-marketplace-p1, Q-AIM-15 (c): the AI General hall is not published until real records exist)
// (resume-pr703: `--arena-walk` — the build's flag of the same name, off by default — expects the hall and the walkthrough)
if (opt['arena-walk']) check(['hall.html', 'hall/hall.mjs', 'hall/hall-text.json', 'hall/arena-walk.json'].every(f => existsSync(join(D, 'frontier', f))), 'the AI General hall + arena walkthrough are in dist/ (--arena-walk)');
else check(!existsSync(join(D, 'frontier', 'hall.html')) && !existsSync(join(D, 'frontier', 'hall')), 'the AI General hall (frontier/hall.html, frontier/hall/) is not in dist/ (Q-AIM-15)');
check(worldBytes < 1048576, `world bundle ${(worldBytes / 1024).toFixed(0)} KiB (< 1,024 KiB)`);
// (pmc-enable, owner r0ze 2026-12-08 10:07: the path map changes are ON by default — boot.mjs imports their world side,
//  frontier/demo-mapchanges.js, beside the kernel, and page-app.mjs the map overlay's chunk (maphud.mjs: the chunk that
//  exports startMapHud) at once, on every page but ?mapchanges=0 — so both are first-load script, counted here)
const mcFiles = new Set();
async function followMc(f) {
  if (eager.has(f) || mcFiles.has(f)) return; mcFiles.add(f);
  const src = await readFile(join(D, 'frontier', f), 'utf8');
  for (const m of src.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/(chunk-[A-Z0-9]+\.mjs)["']/g)) await followMc(m[1]);
}
const mapHud = [];
for (const f of bundled) if (/export\{[^}]*\bstartMapHud\b/.test(await readFile(join(D, 'frontier', f), 'utf8'))) mapHud.push(f);
for (const f of mapHud) await followMc(f);
let mcBytes = 0; for (const f of mcFiles) mcBytes += (await stat(join(D, 'frontier', f))).size;
const mcWorld = await stat(join(D, 'frontier', 'demo-mapchanges.js')).then(x => x.size, () => -1);
check(mapHud.length === 1 && mcWorld > 0, `the map changes' two parts are in the bundle (overlay chunk ${mapHud.join(' ') || 'none'}, demo-mapchanges.js ${mcWorld} B)`);
mcBytes += Math.max(0, mcWorld);
const firstLoad = firstLoadBudget(eagerBytes + worldBytes + mcBytes, opt['max-js-kib']);
check(firstLoad.ok, `first-load script ${firstLoad.text}: page bundle ${eager.size} files ${(eagerBytes / 1024).toFixed(0)} KiB + world + map changes ${mcFiles.size + 1} files ${(mcBytes / 1024).toFixed(0)} KiB (≤ ${opt['max-js-kib']} KiB)`);
const endpoints = world.match(/https?:\/\/[a-z0-9.-]+(?::\d+)?/gi) ?? [];
const bad = [...new Set(endpoints)].filter(u => /devnet|mainnet|rpc|helius|solana\.com|localhost|127\.0\.0\.1/i.test(u));
check(bad.length === 0, `the world bundle names no RPC / devnet / localhost endpoint${bad.length ? `: ${bad.join(' ')}` : ''}`);
check(world.includes('walletless demo: no network'), 'the world refuses requests to other origins');
for (const f of ['wasm/frontier.wasm', 'wasm/frontier.wasm.sha256', 'app.mjs', 'app.bundle.mjs', 'seal-worker.mjs', 'frontier.css', 'art/ui/icons.svg']) {
  let ok = false; try { ok = (await stat(join(D, 'frontier', f))).isFile(); } catch { ok = false; }
  check(ok, `frontier/${f} is in the bundle`);
}
// (item ㉓) the music pack: every track the manifest lists is there at its measured size, named by its state; it is
// counted apart (fetched one bed at a time after the first gesture, never in a cold load: smoke-bgm.mjs)
const BGM_DIR = join(D, 'frontier', 'bgm');
let bgmBytes = 0;
{
  let m = null; try { m = JSON.parse(await readFile(join(BGM_DIR, 'MANIFEST.json'), 'utf8')); } catch { m = null; }
  check(m?.schema === 1 && Array.isArray(m.tracks) && m.tracks.length > 0, `frontier/bgm/MANIFEST.json is there (${m?.tracks?.length ?? 0} tracks)`);
  for (const t of m?.tracks ?? []) {
    let size = -1; try { size = (await stat(join(BGM_DIR, t.file))).size; } catch { size = -1; }
    check(t.file === `${t.state}.mp3` && size === t.enc_bytes && Number.isFinite(Number(t.I_lufs_enc)), `bgm ${t.state}: ${t.file} ${size} bytes (manifest ${t.enc_bytes}), I ${t.I_lufs_enc} LUFS`);
    bgmBytes += Math.max(0, size);
  }
  check(bgmBytes / 1048576 <= Number(opt['max-bgm-mib']), `music pack ${(bgmBytes / 1048576).toFixed(1)} MiB (≤ ${opt['max-bgm-mib']} MiB)`);
  check(!(await readFile(join(D, 'frontier', 'index.html'), 'utf8')).includes('.mp3'), 'frontier/index.html names no music file (nothing to preload)');
}
let bytes = 0, files = 0;
async function walk(d) { for (const e of await readdir(d, { withFileTypes: true })) { const p = join(d, e.name); if (p === BGM_DIR) continue; if (e.isDirectory()) await walk(p); else { files++; bytes += (await stat(p)).size; } } }
await walk(D);
check(bytes / 1048576 <= Number(opt['max-mib']), `bundle ${files} files, ${(bytes / 1048576).toFixed(1)} MiB without the music pack (≤ ${opt['max-mib']} MiB)`);
console.log(fails.length ? `\n${fails.length} check(s) failed` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
