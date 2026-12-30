#!/usr/bin/env node
// Build the walletless static demo: `node build.mjs [--out dist] [--live-url URL] [--base /wylls/] [--site-url https://r0ze998.github.io/wylls/] [--turn 12] [--delay 3] [--default-mode war|classic]`.
//
//   dist/                 a copy of permutation-server/web/ (the real page: HTML, JS modules, CSS, art, i18n, wasm)
//   dist/index.html       the one URL to share: opens frontier/ (the game page) at once
//   dist/frontier/demo-world.js   the sample world (screens/liveworld.mjs) + the fetch shim, bundled by esbuild
//   dist/frontier/app.bundle.mjs  the page itself (app.mjs and its ~350 modules), bundled + split by esbuild (first-load size)
//   every game page loads demo-world.js, then app.bundle.mjs in place of app.mjs
//   dist/og-image.png     the link-preview picture (a real screenshot of the demo, og-capture.mjs); with --site-url every
//                         page carries the Open Graph + X card tags that point at it (link unfurls on X/Discord/Slack)
//
// No server, no chain, no wallet, no RPC: the bundle is plain static files and works under any path prefix.
import { build, transform } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { coverHtml } from './src/loadcover.mjs';
import { forwardScript } from './src/rootpage.mjs';
import { SPLIT_GROUPS, splitDictionaries, corpusText } from './src/langsplit.mjs';
import { stripSheetNotes, compactJson, jsonKeysRead, pickJson } from './src/buildtrim.mjs';
import { EN_GROUPS } from '../../permutation-server/web/lang.mjs';   // (node: the dictionaries as written; the page's language is not read here)

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const WEB = join(REPO, 'permutation-server', 'web');
const { values: opt } = parseArgs({ options: {
  out: { type: 'string', default: join(HERE, 'dist') },
  // (no default: the tag's "The live world" link appears only when a real, public live-world page is given — a link to the
  //  source repository under that label would mislead players; verify-pr301, Q-WD-1)
  'live-url': { type: 'string', default: '' },
  // the path the host serves dist/ under (GitHub Pages: /<repo>/). Only 404.html uses it: a host serves 404.html at
  // whatever missing URL was asked for, so its links must be absolute. Every other file stays relative (any prefix).
  base: { type: 'string', default: '' },
  // the absolute https:// URL dist/ is served at (GitHub Pages: https://<owner>.github.io/<repo>/). Link previews need
  // absolute URLs (crawlers run no script and resolve nothing): with it every page gets the og:/twitter: tags; without
  // it there are none. Its path must be --base when both are given.
  'site-url': { type: 'string', default: '' },
  turn: { type: 'string', default: '12' }, delay: { type: 'string', default: '3' }, 'land-ms': { type: 'string', default: '400' },
  // (solo-war-p6, wylls-solo-mvp-handoff.md PR 6 "War を既定にする（旧デモは ?classic=1 で残す）"): what the bare address plays —
  //  'war' (the 75-turn war; the old demo at ?classic=1) or 'classic' (the old demo; the war at ?war=1). THE one switch of the
  //  default (src/warmode.mjs); every other link works under either
  'default-mode': { type: 'string', default: 'war' },
  // (resume-pr703, r0ze 2026-12-18 item 4 "live-checkable", OFF by default: owner Q-AIM-15 (c) keeps the AI General hall
  //  off Pages until real records exist. With it, frontier/hall.html + frontier/hall/ are copied, so the arena
  //  walkthrough opens at frontier/hall.html?data=hall/arena-walk.json — reachable by URL only, no page links it)
  'arena-walk': { type: 'boolean', default: false },
} });
if (!['war', 'classic'].includes(opt['default-mode'])) throw new Error(`--default-mode must be war or classic (got ${opt['default-mode']})`);
const OUT = opt.out;
if (opt.base && !/^\/(?:[\w.-]+\/)*$/.test(opt.base)) throw new Error(`--base must start and end with "/" (got ${opt.base})`);
const SITE = opt['site-url'];
if (SITE) {
  let u = null; try { u = new URL(SITE); } catch {}
  if (!u || u.protocol !== 'https:' || u.href !== SITE || !SITE.endsWith('/') || u.search || u.hash) throw new Error(`--site-url must be an https:// URL ending with "/" (got ${SITE})`);
  if (opt.base && u.pathname !== opt.base) throw new Error(`--site-url path ${u.pathname} is not --base ${opt.base}`);
}
// (worldId: the save's world version, src/save.mjs — filled in below with a hash of the world's rules, so a save is replayed
//  only by the world that wrote it)
const WORLD_ID_SLOT = 'demo-world-id-to-be-filled';
const DEMO = { turnSecs: Number(opt.turn), delaySecs: Number(opt.delay), landMs: Number(opt['land-ms']), liveUrl: opt['live-url'], worldId: WORLD_ID_SLOT, defaultMode: opt['default-mode'] };

// What the page never needs in the demo (server-only pages, the art sources, the docs).
// (ai-marketplace-p1, owner Q-AIM-15 (c) 2026-12-11: the AI General 戦績ホール — frontier/hall.html and frontier/hall/ —
//  is not published on Pages until real records exist; it stays in web/ for local use. check.mjs holds it out of dist/)
// (v1-live-bgm: the music pack lives in web/frontier/bgm/ for the live page; this build still copies only the files its
//  MANIFEST lists, below, as before; livemusic.mjs is the live page's own music start, its tag dropped from the pages here)
const SKIP = [/\/art\/.*\.(?:blend|psd|kra|xcf|md)$/i, /\/README\.md$/i, /\.test\.mjs$/, /\/frontier\/bgm(?:\/.*)?$/, /\/frontier\/livemusic\.mjs$/, /\/frontier\/devnetnotice\.(?:mjs|css)$/, /\/lang\/en-frontier-live\.mjs$/, ...(opt['arena-walk'] ? [] : [/\/frontier\/hall(?:\.html|\/.*)?$/])];
const t0 = Date.now();
await rm(OUT, { recursive: true, force: true });
await cp(WEB, OUT, { recursive: true, filter: src => !SKIP.some(re => re.test(src)) });
// the background music pack (item ㉓): MANIFEST.json and the state-named files it lists (bgm/README.md says how a take
// was chosen and how to swap one). Fetched by the page only after the first gesture, one bed at a time (fx/music.mjs).
{
  const BGM = join(WEB, 'frontier', 'bgm'), manifest = JSON.parse(await readFile(join(BGM, 'MANIFEST.json'), 'utf8'));
  await mkdir(join(OUT, 'frontier', 'bgm'), { recursive: true });
  await cp(join(BGM, 'MANIFEST.json'), join(OUT, 'frontier', 'bgm', 'MANIFEST.json'));
  for (const t of manifest.tracks) {
    if (!/^[\w.-]+\.mp3$/.test(t.file) || t.file !== `${t.state}.mp3`) throw new Error(`walletless demo: bgm/MANIFEST.json names ${t.file} for ${t.state} (want <state>.mp3)`);
    await cp(join(BGM, t.file), join(OUT, 'frontier', 'bgm', t.file));
  }
}

// ------------------------------------------------------------------ the world bundle
const embedded = {
  'presets.json': await readFile(join(REPO, 'frontier-abi', 'vectors', 'presets.json'), 'utf8'),
  'frontier-vectors.json': await readFile(join(REPO, 'permutation-gateway', 'test', 'frontier-vectors.json'), 'utf8'),
};
// (demo-bundle-headroom-1223) the two files are JSON written for reading (two-space indent, a line per value), and the
// world only ever JSON.parses them (screens/world.mjs, test/fixtures/frontier/make-fixtures.mjs): they ride in the world
// bundle without that white space — the same values, about 24 KiB less first-load script (src/buildtrim.mjs)
let jsonTrimmed = 0;
// … and of the fixture vectors only the parts the world reads. Their one reader in the world bundle is
// test/fixtures/frontier/make-fixtures.mjs (three addresses); the clash model's, the codec's and the seal's test cases
// (~66 KiB) were shipped and parsed at every load for nothing. Which parts: read from that module's own source, so a new
// `vectors.<part>` there is embedded by the next build; any other use of the value, or another reader, stops the build
// (below, once the world bundle's inputs are known).
const VECTORS = 'frontier-vectors.json', VECTORS_READER = join(REPO, 'permutation-gateway', 'test', 'fixtures', 'frontier', 'make-fixtures.mjs');
const vectorParts = [...jsonKeysRead(await readFile(VECTORS_READER, 'utf8'), 'vectors', relative(REPO, VECTORS_READER))];
for (const [name, text] of Object.entries(embedded)) {
  embedded[name] = name === VECTORS ? pickJson(text, vectorParts, name) : compactJson(text, name);
  jsonTrimmed += Buffer.byteLength(text) - Buffer.byteLength(embedded[name]);
}
const virtual = {
  name: 'demo-virtual',
  setup(b) {
    const shims = { 'node:fs': 'shim-fs.mjs', 'node:path': 'shim-path.mjs', 'node:url': 'shim-url.mjs' };
    b.onResolve({ filter: /^node:(fs|path|url)$/ }, a => ({ path: join(HERE, 'src', shims[a.path]) }));
    b.onResolve({ filter: /^node:/ }, a => ({ errors: [{ text: `walletless demo: ${a.path} has no browser shim (imported by ${a.importer})` }] }));
    // the sample world's kernel reads the wasm with node:fs: the browser kernel is loaded before the world is made
    b.onResolve({ filter: /\/kernel\.mjs$/ }, a => (a.importer.includes(`${join('screens')}`) ? { path: join(HERE, 'src', 'kernel.mjs') } : undefined));
    b.onResolve({ filter: /^demo:(files|config)$/ }, a => ({ path: a.path, namespace: 'demo' }));
    // The world takes data helpers from the page's modules (keys, codecs, clash arguments, the clock), never its UI:
    // the page's modules are marked free of side effects here, so the world bundle keeps only what it calls and not
    // the text tables, effects and state that come along by import (the page has its own copies in its bundle).
    b.onResolve({ filter: /\.mjs$/ }, async a => {
      if (a.namespace !== 'file' || a.pluginData?.inner) return undefined;
      const r = await b.resolve(a.path, { resolveDir: a.resolveDir, kind: a.kind, importer: a.importer, pluginData: { inner: true } });
      return r.errors.length || !r.path.startsWith(WEB + '/') ? undefined : { ...r, sideEffects: false };
    });
    b.onLoad({ filter: /.*/, namespace: 'demo' }, a => ({ loader: 'js', contents: a.path === 'demo:files' ? `export const FILES = ${JSON.stringify(embedded)};` : `export const DEMO = Object.freeze(${JSON.stringify(DEMO)});` }));
  },
};
const WORLD_BUILD = {
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, legalComments: 'none', charset: 'utf8',
  // (path-map-changes: boot.mjs fetches the map changes' world side at run time — on every page but ?mapchanges=0)
  external: ['./demo-mapchanges.js', './demo-pacts.js'],
  inject: [join(HERE, 'src', 'shim-globals.mjs')],
  nodePaths: [join(HERE, 'node_modules')],
  plugins: [virtual], logLevel: 'warning',
  // (test-gaps-17, D-verify-pr345-1: esbuild reads the nearest tsconfig.json up the directory tree, also OUTSIDE the
  //  repo — a "strict" one above a checkout added "use strict" and so another world id. The bundles take no tsconfig)
  tsconfigRaw: {},
};
const BOOT = join(HERE, 'src', 'boot.mjs');
const res = await build({ ...WORLD_BUILD, entryPoints: [BOOT], outfile: join(OUT, 'frontier', 'demo-world.js'), metafile: true });
// (demo-bundle-headroom-1223) the vectors are embedded in part (above): nothing else in the world bundle may read them
{
  const readers = [];
  for (const i of Object.keys(res.metafile.inputs)) {
    if (i.includes(':') || i.includes('node_modules')) continue;
    const p = join(process.cwd(), i);
    // (a module that names the file in its code; a `//` line that only speaks of it — web/frontier/abi.mjs — is no reader)
    if ((await readFile(p, 'utf8')).split('\n').some(l => l.includes(VECTORS) && !/^\s*(?:\/\/|\*)/.test(l))) readers.push(p);
  }
  if (readers.length !== 1 || readers[0] !== VECTORS_READER) throw new Error(`walletless demo: ${VECTORS} is embedded with only the parts ${relative(REPO, VECTORS_READER)} reads (${vectorParts.join(', ')}), but the world bundle's modules naming it are: ${readers.map(p => relative(REPO, p)).join(' ') || 'none'}`);
}
// (path-map-changes) the world side of the path map changes (screens/demomapchanges-world.mjs), its own file: boot.mjs
// imports it beside the kernel (pmc-enable: ON by default, so it IS part of the first load — check.mjs counts it)
await build({
  entryPoints: [join(HERE, '..', 'screens', 'demomapchanges-world.mjs')],
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, legalComments: 'none', charset: 'utf8',
  outfile: join(OUT, 'frontier', 'demo-mapchanges.js'), logLevel: 'warning', tsconfigRaw: {},
});
// (solo-war-p2) the war's pacts' world side (screens/pactworld.mjs), its own file: boot.mjs imports it only with ?war=1,
// so it is no part of the classic page's first load
await build({
  entryPoints: [join(HERE, '..', 'screens', 'pactworld.mjs')],
  bundle: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, legalComments: 'none', charset: 'utf8',
  outfile: join(OUT, 'frontier', 'demo-pacts.js'), logLevel: 'warning', tsconfigRaw: {},
});
// the world's id: sha256, first 16 hex, of what a saved world is made again from (src/worldrules.mjs says what that is) — never of
// the page's own script round it: with that in the number every repair of the save itself threw away the games it was to keep
const RULES = await (async () => {
  const code = (await build({ ...WORLD_BUILD, entryPoints: [join(HERE, 'src', 'worldrules.mjs')], write: false })).outputFiles[0].text;
  if (code.includes(WORLD_ID_SLOT)) throw new Error('walletless demo: the world\'s rules read the page\'s own settings (demo:config), which are not in their number');
  const marked = [...(await readFile(BOOT, 'utf8')).matchAll(/^\/\/ <world-rules>[^]*?^\/\/ <\/world-rules>$/gm)].map(m => m[0]);
  if (!['const createLive = ', 'const MAP_CHANGES = ', 'const WAR_OPT = ', 'const live = createLive({'].every(x => marked.some(m => m.includes(x)))) throw new Error('walletless demo: src/boot.mjs makes the world outside its world-rules marks');
  const parts = [code, ...await Promise.all(marked.map(async m => (await transform(m, { minify: true, legalComments: 'none', charset: 'utf8', target: 'es2022', tsconfigRaw: {} })).code)),
    ...await Promise.all(['demo-mapchanges.js', 'demo-pacts.js'].map(f => readFile(join(OUT, 'frontier', f), 'utf8'))), JSON.stringify([DEMO.turnSecs, DEMO.delaySecs, DEMO.landMs])];
  return createHash('sha256').update(parts.join('\n\0\n')).digest('hex').slice(0, 16);
})();
// (the page published on 2026-12-28 stood here, its own number under the one these rules had then. The War's science is another rule
//  since 2026-12-29, so a game saved there cannot go on, and is said to be over. For a build whose rules only LOOK different: { its own number: the published one })
const SAME_WORLD = {};
const WORLD_ID = SAME_WORLD[RULES] ?? RULES;
const worldFile = join(OUT, 'frontier', 'demo-world.js');
const worldSrc = await readFile(worldFile, 'utf8');
if (worldSrc.split(WORLD_ID_SLOT).length !== 2) throw new Error('walletless demo: the world id slot is not in the world bundle exactly once');
await writeFile(worldFile, worldSrc.replace(WORLD_ID_SLOT, WORLD_ID));

// ------------------------------------------------------------------ the page bundle (first-load size)
// The real page is about 340 ES modules (≈ 7 MiB with their comments) fetched in an import waterfall. esbuild bundles
// them, minified and split at the page's own dynamic imports, into frontier/*.bundle.mjs + frontier/chunk-*.mjs. The
// module sources are not changed; the copies under dist/ stay (the seal workers and the council page load them).
// Every chunk sits in frontier/, so a module's `import.meta.url` (its art, css, wasm and worker URLs) is rebased
// from frontier/ to where the module was: `new URL('map/sprites.mjs', import.meta.url).href` for map/sprites.mjs.
const FRONTIER = join(WEB, 'frontier');
let configPatched = 0;
const CONFIG = join(FRONTIER, 'config.mjs'), DEV_LINE = 'const dev = LOOPBACK(host);', DEMO_DEV_LINE = 'const dev = true; // walletless demo build: the Dev Wallet on any host';
// (launcher-page first-load trim, 2026-12-28) see the rebase plugin below
let launcherPageCut = 0;
const APP = join(FRONTIER, 'app.mjs'), LAUNCHER_LINE = '  if (localPlayRequested(cfg)) cfg = (await openLocalPlayGate({ cfg, makeHerald: base => createHerald({ base }) }).ready).cfg;\n';
// (item25-1-village first-load trim) see the rebase plugin below
let devnetTextTrimmed = 0;
// (demo-bundle-headroom-1223) the notes written inside the modules' style-sheet strings (`const CSS = \`…/* why */…\``)
// are not bundled: src/buildtrim.mjs. Only this bundle's copy — the sources keep their notes and their line numbers.
const sheetNotes = { files: 0, dropped: 0, kept: 0, bytes: 0 };
const DEMO_DEVNET_ONLY_TEXT = new Map([
  [join(FRONTIER, 'fi18n.mjs'), [
    [/^(\s*SponsorVillage\w+: \(\) => L`)[^`]*(`,)$/gm, '$1$2', 7],
    [/^(\s*SponsorMarch\w+: \(\) => L`)[^`]*(`,)$/gm, '$1$2', 5],
  ]],
  [join(WEB, 'lang', 'en-frontier.mjs'), [
    [/^\s*"[^"]*(?:運営が立て替える最初の村|今日、運営が費用を立て替える枠（参加と最初の村）|今日、運営が参加と最初の村の費用|運営が最初の村を立て替えるには|運営の記録が書けなかったため、村を送りませんでした)[^"]*": "[^"]*",$/gm, '', 7],
    [/^\s*"[^"]*(?:今は運営が行軍の費用を立て替えていません|今日、運営が費用を立て替える行軍の枠は埋まりました|あなたの今日の費用なしの行軍は上限に達しました|運営が立て替えるのはチップが「標準」の行軍だけです|この行軍は運営の上限より多くの費用がかかるため、送りませんでした)[^"]*": "[^"]*",$/gm, '', 5],
  ]],
  [join(FRONTIER, 'screens', 'join.mjs'), [[/(FS\.devnetPlay\?.sponsoredVillage === true \? L`)[^`]*(`)/g, '$1$2', 1]]],
  [join(WEB, 'lang', 'en-frontier-play.mjs'), [[/^\s*'devnet では、参加と最初の村の手数料と家賃は運営が立て替えます[^']*': '[^']*',$/gm, '', 1]]],
  // (v1-li5-research) the research pledge's refusal texts (hud/research.mjs researchRefusalText): said only after a
  //  ResearchPledge / ResearchApply from the village card's research part, which needs the world goals judge's research
  //  answer (hud/worldgoals.mjs: a loopback launcher's /goals-world/, or the devnet gateway) — the walletless demo has
  //  neither, and its science path is the goal card's (Q-CORNER-1 (a)). Dropped here so the research confirm dialog
  //  (Q-LI-1 (a)) adds nothing to the demo's first load.
  [join(FRONTIER, 'hud', 'research.mjs'), [[/(pc === \d+ \? L`)[^`]*(`)/g, '$1$2', 7]]],
]);
const rebase = {
  name: 'demo-import-meta',
  setup(b) {
    b.onLoad({ filter: /\.mjs$/ }, async a => {
      let src = await readFile(a.path, 'utf8');
      let noted = false;
      { const r = stripSheetNotes(src); sheetNotes.kept += r.kept; if (r.dropped) { src = r.src; noted = true; sheetNotes.files++; sheetNotes.dropped += r.dropped; sheetNotes.bytes += r.bytes; } }
      // The demo's guest signs with the page's test Dev Wallet (screens/world.mjs storageFor: its fixed sample seed and
      // `ps-wallet`); the page offers that wallet only when `cfg.dev`, which config.mjs reads from a loopback hostname.
      // GitHub Pages is not loopback, so there the page found no wallet and asked for one (fix-demo-wallet-p0): the demo
      // bundle's config says dev on every host. Only this bundle: the real page's config.mjs is unchanged.
      if (a.path === CONFIG) {
        if (!src.includes(DEV_LINE)) throw new Error(`walletless demo: ${DEV_LINE} is no longer in frontier/config.mjs (the demo must offer the Dev Wallet on any host)`);
        src = src.replace(DEV_LINE, DEMO_DEV_LINE); configPatched++;
        if (!src.includes('import.meta.url')) return { loader: 'js', contents: src };
      }
      // (launcher-page first-load trim, 2026-12-28) before the game, app.mjs opens the start page of a test world that runs
      //  on the player's own machine: `?localPlay=1` on a loopback host, a page served by that world's launcher
      //  (flocalplay.mjs openLocalPlayGate, with its test wallet, its store for that wallet and its list of worlds). The
      //  walletless demo is served by no launcher, and on a public host localPlayRequested never says yes, so nobody can
      //  come to that page here. One line calls it; without the line esbuild leaves out what only that page needs, about
      //  51 KiB of the first load. Only this bundle drops it: app.mjs, and every page served from it, are unchanged.
      if (a.path === APP) {
        if (src.split(LAUNCHER_LINE).length !== 2) throw new Error('walletless demo: frontier/app.mjs does not open the launcher\'s start page with exactly the one line that this bundle leaves out');
        src = src.replace(LAUNCHER_LINE, ''); launcherPageCut++;
        if (!src.includes('import.meta.url')) return { loader: 'js', contents: src };
      }
      // (item25-1-village first-load trim) the devnet page's operator-paid FIRST village texts — its seven relay refusals
      //  (fi18n.mjs + lang/en-frontier.mjs) and the join note for it (screens/join.mjs + lang/en-frontier-play.mjs) — are
      //  shown only when the devnet play config says first_village.sponsored, which the walletless demo never reads
      //  (devnetPlay stays null there: no herald). Only this bundle drops them, to stay in the 4,608 KiB first-load
      //  budget; the sources, and the devnet page served from them, are unchanged.
      const trim = DEMO_DEVNET_ONLY_TEXT.get(a.path);
      if (trim) {
        for (const [re, to, want] of trim) {
          const n = (src.match(re) ?? []).length;
          if (n !== want) throw new Error(`walletless demo: ${relative(WEB, a.path)} has ${n} of a demo-unreachable text (want ${want})`);
          src = src.replace(re, to);
        }
        devnetTextTrimmed++;
      }
      if (trim && !src.includes('import.meta.url')) return { loader: 'js', contents: src };
      if (!a.path.startsWith(WEB + '/') || !src.includes('import.meta.url')) return noted ? { loader: 'js', contents: src } : undefined;
      const rel = relative(FRONTIER, a.path).split('\\').join('/');
      return { loader: 'js', contents: src.replaceAll('import.meta.url', `new URL(${JSON.stringify(rel)}, import.meta.url).href`) };
    });
  },
};
// (first-load-trim) the old server pages' English dictionaries, split: the keys this bundle could ask for stay in their
// module, the rest go to the lazy chunk src/lang-rest-table.mjs (src/langsplit.mjs). What the bundle could ask for is read
// from the bundle itself, built once more here with those dictionaries left empty, plus the world bundle and the pages'
// static markup.
const PAGE_ENTRIES = { 'app.bundle': join(HERE, 'src', 'page-app.mjs'), 'agent-page.bundle': join(FRONTIER, 'agent-page.mjs') };
const PAGE_OPTS = { bundle: true, splitting: true, format: 'esm', platform: 'browser', target: 'es2022', minify: true, legalComments: 'none', charset: 'utf8', entryNames: '[name]', chunkNames: 'chunk-[hash]', outExtension: { '.js': '.mjs' }, logLevel: 'error', tsconfigRaw: {} };
const LANG_DIR = join(WEB, 'lang'), REST_TABLE = join(HERE, 'src', 'lang-rest-table.mjs');
const langFile = g => join(LANG_DIR, `en-${g}.mjs`);
const langSplit = await (async () => {
  const blank = { name: 'demo-lang-blank', setup(b) { b.onLoad({ filter: /\/lang\/en-[\w-]+\.mjs$/ }, () => ({ loader: 'js', contents: 'export default {};' })); } };
  const probe = await build({ ...PAGE_OPTS, entryPoints: PAGE_ENTRIES, outdir: join(OUT, 'frontier'), write: false, plugins: [blank] });
  const texts = probe.outputFiles.map(f => f.text);
  // (the world bundle and every world-side file beside it: demo-world.js, demo-mapchanges.js, …)
  for (const f of await readdir(join(OUT, 'frontier'))) if (/^demo-[\w-]+\.js$/.test(f)) texts.push(await readFile(join(OUT, 'frontier', f), 'utf8'));
  for (const d of [OUT, join(OUT, 'frontier')]) for (const f of await readdir(d)) if (f.endsWith('.html')) texts.push(await readFile(join(d, f), 'utf8'));
  const groups = {};
  for (const g of SPLIT_GROUPS) groups[g] = EN_GROUPS[g];
  return splitDictionaries(groups, corpusText(texts.join('\n')), join(LANG_DIR, 'helpers.mjs'));
})();
const langPlugin = {
  name: 'demo-lang-split',
  setup(b) {
    const files = new Map(SPLIT_GROUPS.map(g => [langFile(g), langSplit.eager[g]]));
    b.onLoad({ filter: /\/lang\/en-[\w-]+\.mjs$/ }, a => (files.has(a.path) ? { loader: 'js', contents: files.get(a.path), resolveDir: LANG_DIR } : undefined));
    b.onLoad({ filter: /\/lang-rest-table\.mjs$/ }, a => (a.path === REST_TABLE ? { loader: 'js', contents: langSplit.rest, resolveDir: LANG_DIR } : undefined));
  },
};
const pageRes = await build({
  ...PAGE_OPTS, entryPoints: PAGE_ENTRIES, outdir: join(OUT, 'frontier'),
  plugins: [langPlugin, rebase], metafile: true,
});
// (fix-lp76, Q-LP76-2 (a): the path effects' chunk is asked for once more after a failed fetch, under a URL of its own —
//  src/pathfx-load.mjs; esbuild named the chunk, so its file name is written into the loader's slot here)
{
  const PATHFX_SLOT = 'pathfx-chunk-file-to-be-filled';
  const outs = Object.entries(pageRes.metafile.outputs);
  const lazy = outs.filter(([, o]) => o.entryPoint && /(?:^|\/)src\/pathfx-lazy\.mjs$/.test(o.entryPoint.split('\\').join('/'))).map(([f]) => f.split(/[\\/]/).pop());
  if (lazy.length !== 1 || !/^chunk-[A-Z0-9]+\.mjs$/.test(lazy[0])) throw new Error(`walletless demo: the path effects' chunk is not one chunk-….mjs file (${lazy.join(' ') || 'none'})`);
  let filled = 0;
  for (const f of await readdir(join(OUT, 'frontier'))) {
    if (!/^(?:chunk-[A-Z0-9]+|app\.bundle)\.mjs$/.test(f)) continue;
    const p = join(OUT, 'frontier', f), src = await readFile(p, 'utf8'), n = src.split(PATHFX_SLOT).length - 1;
    if (n) { await writeFile(p, src.replaceAll(PATHFX_SLOT, lazy[0])); filled += n; }
  }
  if (filled !== 1) throw new Error(`walletless demo: the path effects' retry slot is in the page bundle ${filled} times (want once, src/pathfx-load.mjs)`);
}
// (lazy-budget-2: the battle aftermath's chunk — fx/aftermath.mjs, imported by fx/aftermath-load.mjs — is asked for again
//  after a failed fetch under a URL of its own, the same way; that module's import.meta.url is rebased to frontier/fx/
//  (see `rebase` above), so its slot gets the chunk's name one folder up: ../chunk-….mjs)
{
  const SLOT = 'aftermath-chunk-file-to-be-filled';
  const outs = Object.entries(pageRes.metafile.outputs);
  const lazy = outs.filter(([, o]) => o.entryPoint && /(?:^|\/)frontier\/fx\/aftermath\.mjs$/.test(o.entryPoint.split('\\').join('/'))).map(([f]) => f.split(/[\\/]/).pop());
  if (lazy.length !== 1 || !/^chunk-[A-Z0-9]+\.mjs$/.test(lazy[0])) throw new Error(`walletless demo: the battle aftermath's chunk is not one chunk-….mjs file (${lazy.join(' ') || 'none'})`);
  let filled = 0;
  for (const f of await readdir(join(OUT, 'frontier'))) {
    if (!/^(?:chunk-[A-Z0-9]+|app\.bundle)\.mjs$/.test(f)) continue;
    const p = join(OUT, 'frontier', f), src = await readFile(p, 'utf8'), n = src.split(SLOT).length - 1;
    if (n) { await writeFile(p, src.replaceAll(SLOT, `../${lazy[0]}`)); filled += n; }
  }
  if (filled !== 1) throw new Error(`walletless demo: the battle aftermath's retry slot is in the page bundle ${filled} times (want once, fx/aftermath-load.mjs)`);
}
if (devnetTextTrimmed !== DEMO_DEVNET_ONLY_TEXT.size) throw new Error(`walletless demo: the devnet-only first-village texts were trimmed in ${devnetTextTrimmed} files (want ${DEMO_DEVNET_ONLY_TEXT.size})`);
if (launcherPageCut !== 1) throw new Error(`walletless demo: frontier/app.mjs was bundled ${launcherPageCut} times without the launcher's start page (want once)`);
if (configPatched !== 1) throw new Error(`walletless demo: frontier/config.mjs was bundled ${configPatched} times with the demo's Dev Wallet line (want once)`);
// the page's style sheets, minified in place (their url(…) stay relative to the sheet)
let cssIn = 0, cssOut = 0;
async function cssWalk(d) {
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) await cssWalk(p);
    else if (e.name.endsWith('.css')) {
      const src = await readFile(p, 'utf8');
      const out = (await transform(src, { loader: 'css', minify: true, target: 'chrome110', legalComments: 'none' })).code;
      cssIn += src.length; cssOut += out.length; await writeFile(p, out);
    }
  }
}
await cssWalk(OUT);

// ------------------------------------------------------------------ the pages
const TAG = '<script type="module" src="demo-world.js"></script>\n';
const pages = (await readdir(join(OUT, 'frontier'))).filter(f => f.endsWith('.html'));
for (const f of pages) {
  const p = join(OUT, 'frontier', f);
  let s = await readFile(p, 'utf8');
  if (!/<script type="module" src="(?:app|agent-page)\.mjs"><\/script>/.test(s)) continue;
  // (v1-live-bgm) the live page's music start (livemusic.mjs) is not the demo's: the bundle starts demo/src/bgmhud.mjs
  const LIVE_MUSIC = '<script type="module" src="livemusic.mjs"></script>\n';
  if (f === 'index.html') { if (s.split(LIVE_MUSIC).length !== 2) throw new Error(`walletless demo: frontier/index.html has no one ${LIVE_MUSIC.trim()} line to drop`); s = s.replace(LIVE_MUSIC, ''); }
  // (fix-loop43, loop-play43 nit-2: the game page opens under a plain cover that goes in one step once its first screen
  //  rests — src/loadcover.mjs — so the load's own steps are never seen moving)
  const game = f === 'index.html' && /<script type="module" src="app\.mjs"><\/script>/.test(s);
  s = s.replace(/<script type="module" src="(app|agent-page)\.mjs"><\/script>/, (m, name) => `${TAG}<script type="module" src="${name}.bundle.mjs"></script>`);
  // (v1-live-phone-hud: the live shared map's own phone layout + corner HUD, frontier/hud/livehud.mjs, is not the demo's: the
  //  demo's HUD modules do that part — the tag goes, so the demo loads nothing of it; check.mjs holds it)
  s = s.replace('<script type="module" src="hud/livehud.mjs"></script>\n', '');
  // (v1-devnet-notice: the live devnet page's short test-network notice, frontier/devnetnotice.mjs, is not the demo's — the
  //  demo is no test network world, and its first load is at budget: the tag goes, and the module, its sheet and its words
  //  are not copied (SKIP above); check.mjs holds it)
  { const DN = '<script type="module" src="devnetnotice.mjs"></script>\n'; if (f === 'index.html' && s.split(DN).length !== 2) throw new Error(`walletless demo: frontier/index.html has no one ${DN.trim()} line to drop`); s = s.replace(DN, ''); }
  if (game) { if (!/<body[^>]*>\n/.test(s)) throw new Error(`${f}: no <body> line for the load cover`); s = s.replace(/(<body[^>]*>\n)/, (m, b) => b + coverHtml()); }
  await writeFile(p, s);
}
// (LPT-10: the entry page hands the address's own ?… and #… on to the game page — …/wylls/?tiles=off, ?lang=ja — a plain
//  meta refresh dropped them; without scripts the refresh still opens the game)
await writeFile(join(OUT, 'index.html'), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${forwardScript()}
<noscript><meta http-equiv="refresh" content="0; url=frontier/index.html"></noscript>
<meta name="description" content="Wylls — a 15-minute war of six nations in your browser. Free.">
<title>Wylls — playable demo</title>
<link rel="icon" href="frontier/art/ui/logo.svg" type="image/svg+xml">
</head>
<body style="background:#10221f;color:#e8dfc8;font:16px system-ui,sans-serif">
<p><a href="frontier/index.html" style="color:#e8dfc8">Wylls — open the playable demo</a></p>
</body>
</html>
`);
// (GitHub Pages) a missing path — an old or mistyped link — sends the player to the demo instead of a host error page
if (opt.base) await writeFile(join(OUT, '404.html'), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="refresh" content="0; url=${opt.base}">
<meta name="robots" content="noindex">
<title>Wylls — playable demo</title>
</head>
<body style="background:#10221f;color:#e8dfc8;font:16px system-ui,sans-serif">
<p><a href="${opt.base}" style="color:#e8dfc8">Wylls — open the playable demo</a></p>
</body>
</html>
`);
// ------------------------------------------------------------------ the link preview (Open Graph + X card)
// og-image.png: a real 1200×630 screenshot of this demo (og-capture.mjs). Its URL carries a hash of the picture
// (?v=…), so a new picture is fetched again by sites that keep a link's preview by image URL.
const OG_IMAGE = 'og-image.png';
const ogPng = await readFile(join(HERE, OG_IMAGE));
await writeFile(join(OUT, OG_IMAGE), ogPng);
const OG = Object.freeze({
  title: 'Wylls — a world of six nations, playable in your browser',
  // (owner Q-VSW6D-1 (b), r0ze 2026-12-13 11:26: the link preview describes the WAR — the bare address's game since
  //  solo-war-p6 — and has no wallet word: no crypto word on a player-facing surface, link previews included)
  description: 'A 15-minute war of six nations in your browser: ally, betray and race five paths to victory. Free.',
  imageAlt: 'The Wylls map: hex land with villages, a nation\'s flag and its hero',
  site: '@wyllsOS',
});
let ogPages = 0;
if (SITE) {
  const esc = t => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const image = `${SITE}${OG_IMAGE}?v=${createHash('sha256').update(ogPng).digest('hex').slice(0, 8)}`;
  const tags = [
    ['name', 'description', OG.description],
    ['property', 'og:type', 'website'], ['property', 'og:site_name', 'Wylls'], ['property', 'og:locale', 'en_US'],
    ['property', 'og:url', SITE], ['property', 'og:title', OG.title], ['property', 'og:description', OG.description],
    ['property', 'og:image', image], ['property', 'og:image:type', 'image/png'],
    ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'], ['property', 'og:image:alt', OG.imageAlt],
    ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:site', OG.site],
    ['name', 'twitter:title', OG.title], ['name', 'twitter:description', OG.description],
    ['name', 'twitter:image', image], ['name', 'twitter:image:alt', OG.imageAlt],
  ].map(([k, n, v]) => `<meta ${k}="${n}" content="${esc(v)}">`).join('\n') + '\n';
  // every HTML file a link can land on: each top-level page (the shared URL, the 404 page, and pages copied from web/
  // such as spectate.html — reachable by URL even if no demo page links it, verify-pr338) and each page under frontier/
  const html = [...(await readdir(OUT)).filter(f => f.endsWith('.html')), ...(await readdir(join(OUT, 'frontier'))).filter(f => f.endsWith('.html')).map(f => `frontier/${f}`)];
  for (const f of html) {
    const p = join(OUT, f);
    let s = (await readFile(p, 'utf8')).replace(/<meta name="description" content="[^"]*">\n?/, '');
    if (s.split('</head>').length !== 2) throw new Error(`walletless demo: ${f} has no single </head> for the link-preview tags`);
    await writeFile(p, s.replace('</head>', `${tags}</head>`)); ogPages++;
  }
}
// (static hosts that run Jekyll would drop files and folders whose names start with "_")
await writeFile(join(OUT, '.nojekyll'), '');
// (DEMO_META=<file>: write both esbuild metafiles there, for size analysis)
if (process.env.DEMO_META) await writeFile(process.env.DEMO_META, JSON.stringify({ world: res.metafile, page: pageRes.metafile }));

let files = 0, bytes = 0;
async function walk(d) { for (const e of await readdir(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) await walk(p); else { files++; bytes += (await stat(p)).size; } } }
await walk(OUT);
const world = Object.values(res.metafile.outputs)[0].bytes;
const pageOut = Object.values(pageRes.metafile.outputs).reduce((n, o) => n + o.bytes, 0), pageIn = Object.keys(pageRes.metafile.inputs).length;
console.log(`walletless demo → ${relative(process.cwd(), OUT) || '.'}: ${files} files, ${(bytes / 1048576).toFixed(1)} MiB (world bundle ${(world / 1024).toFixed(0)} KiB), ${Date.now() - t0} ms`);
console.log(`  page bundle: ${pageIn} modules → ${Object.keys(pageRes.metafile.outputs).length} files, ${(pageOut / 1024).toFixed(0)} KiB; css ${(cssIn / 1024).toFixed(0)} → ${(cssOut / 1024).toFixed(0)} KiB`);
{ const c = Object.values(langSplit.counts); console.log(`  english split: ${c.reduce((n, x) => n + x.live, 0)} keys of the server pages' dictionaries in the first load, ${c.reduce((n, x) => n + x.rest, 0)} in the idle chunk (src/langsplit.mjs)`); }
console.log(`  first-load trim: ${sheetNotes.dropped} style-sheet notes of ${sheetNotes.files} modules not bundled (${sheetNotes.bytes} B${sheetNotes.kept ? `; ${sheetNotes.kept} left as written` : ''}), embedded JSON without its white space, the fixture vectors' ${vectorParts.join(', ')} only (${jsonTrimmed} B) (src/buildtrim.mjs)`);
console.log(`  base ${opt.base ? `${opt.base} (404.html sends missing paths there)` : '(none: no 404.html; pass --base /wylls/ for GitHub Pages)'}`);
console.log(`  link preview ${SITE ? `${SITE} (og:/twitter: tags in ${ogPages} pages, ${OG_IMAGE} ${(ogPng.length / 1024).toFixed(0)} KiB)` : '(none: pass --site-url https://… for og:/twitter: tags)'}`);
console.log(`  world id ${WORLD_ID} (a save of other rules starts fresh)${WORLD_ID === RULES ? '' : `; these rules' own number is ${RULES}`}`);
console.log(`  default mode ${DEMO.defaultMode} (the other: ${DEMO.defaultMode === 'war' ? '?classic=1' : '?war=1'})`);
console.log(`  turn ${DEMO.turnSecs} s, first toll after ${DEMO.delaySecs} s, live world link ${DEMO.liveUrl || '(none: pass --live-url https://… to show one)'}`);
