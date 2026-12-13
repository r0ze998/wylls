#!/usr/bin/env node
// test-gaps-21 (item ㉑ #375 science, #382 economy, #386 exploration): the result screen NAMES THE PATH on screen, EN + JA,
// over REAL games of the demo's world — the any-path win and the same-turn tie (Q-SCI-1 a) included.
//
//   node test-gaps-21-paths.mjs --dir dist-pages [--origin https://r0ze998.github.io --prefix /wylls/]
//
// What no key-free CI check saw: the node tests call resultWords() (the words) and the smoke-science / -economy /
// -exploration play-throughs that read the screen join and sign, so they run only in key-tests. test-gaps-18-goal shows
// the result screen of castle games only, and never reads its path line. A goalhud render that drops the path's words
// (every result told as a castle win) or names the wrong path in `data-path` was green in PR CI.
// The page is the BUILT game page with every <script> removed (as test-gaps-18-goal.mjs): one module starts the real goal
// card (goalhud.mjs startGoalHud) over a world stub whose goal() returns the record this script sets. The records are
// three real games of the demo's world played here in Node (keyless createLive, demo/goal-playtest.mjs game(), its
// scripted players), seen from several nations:
//   science   an idle Aster: Borealis + Ember learn 3 techs (views: Aster lost, Borealis won);
//   economy   Cinder's great-work player: its work and Ember's castles in the same turn (views: Cinder won "Economy",
//             Ember won "Flag castles", Aster lost "Flag castles + Economy");
//   exploration  Borealis' explorer without reinforcements: its claim is contested and lost, Dunmar founds the marker
//             (views: Dunmar won, Borealis lost).
// Per view: before the result the card has the one-line any-path rule and a section per path the world plays; at the
// result the screen: Victory / Defeat, `data-path`, the line "Win path: …" / 「勝った道：…」 (resultWords' line), the
// path's own sentence (never the castle sentence for another path), the pill "You won/lost — Play again", no "season",
// no "AI"; Keep looking takes it away for good. Only GET to the site; nothing signed, nothing stored.
import { chromium } from 'playwright-core';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { game } from './goal-playtest.mjs';
import { TEXT, cardModel, resultWords } from './src/goalhud.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
} });
const fails = [];
let oks = 0;
const check = (ok, what) => { if (ok) oks++; else { console.log(`FAIL ${what}`); fails.push(what); } };
const say = what => console.log(`ok   ${what}`);
const D = resolve(opt.dir) + sep, REPO = fileURLToPath(new URL('../../', import.meta.url));
const SRC_OK = ['permutation-gateway/demo/src/', 'permutation-server/web/', 'permutation-gateway/screens/demoeconomy.mjs', 'permutation-gateway/screens/demogoal.mjs', 'permutation-gateway/screens/rules.mjs', 'permutation-gateway/screens/demowin.mjs', 'permutation-gateway/screens/demopot.mjs'];   // (fix-450: goalhud.mjs reads the science rate from rules.mjs and NATION_PATHS from demowin.mjs, #450)   // (fix-loop40 #389: goalhud.mjs reads progressOf from demogoal.mjs, pure; as test-gaps-16/18/19)   // (Pot PR 1: goalhud.mjs's pothud.mjs reads USDC_UNIT from demopot.mjs — pure, no imports)
const o = new URL(opt.origin).origin, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const FIXTURE = `${pre}frontier/test-gaps-21-paths.html`, BOOT = `${pre}__tg21/boot.mjs`, SRC = `${pre}__src/`;
const BAD = /season|シーズン|\bAI\b/i;

// ------------------------------------------------------------------ three real games (Node, keyless)
async function play(args) {
  let L = null;
  const recs = [];
  const r = await game({ ...args, onLook: live => { L = live; recs.push(live.goal()); } });
  const end = L.goal();
  if (!end.result) throw new Error(`no result: ${JSON.stringify(r).slice(0, 200)}`);
  return { before: recs.filter(g => !g.result).at(-1), end };
}
const GAMES = {
  science: await play({ nation: 0, strategy: 'idle', turns: 220, set: {}, science: true }),
  // (econ-escort, owner Q-EL-1/2: the worlds without the player's escort:200 lever — the Cinder/Ember tie is what this reads;
  //  the escorted page is test/web-frontier-econ-levers.test.mjs)
  economy: await play({ nation: 2, strategy: 'economy', turns: 200, set: {}, science: true, economy: { levers: ['none'] } }),
  exploration: await play({ nation: 1, strategy: 'explore', turns: 220, science: true, economy: true, exploration: true, expOpts: { reinforce: 1e9 } }),
};
const pathsOf = g => g.result.paths.map(p => p.path).join('+');
check(pathsOf(GAMES.science.end) === 'science' && pathsOf(GAMES.economy.end) === 'territory+economy' && pathsOf(GAMES.exploration.end) === 'exploration',
  `the games ended by science / a castle+economy tie / exploration (${Object.values(GAMES).map(x => pathsOf(x.end))})`);
/** The game seen from nation P (the record's player and its result, as the world writes them for its player). */
const viewOf = (g, P) => ({ ...g, player: P, result: g.result ? { ...g.result, state: g.result.nations.includes(P) ? 'won' : 'lost' } : null });

// ------------------------------------------------------------------ the page
const shell = (await readFile(join(D, 'frontier', 'index.html'), 'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  // (fix-loop43: the load cover goes with the scripts — the page bundle takes it away, src/loadcover.mjs)
  .replace(/<style id="demo-cover-css">[\s\S]*?<\/style>/, '').replace(/<div id="demo-cover"[\s\S]*?<\/p><\/div>/, '');
check(shell.includes('id="feed"') && !/<script/i.test(shell), 'the built game page, with no script left in the copy');
const page = lang => shell.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`).replace('</body>', `<script type="module" src="${BOOT}"></script></body>`);
const boot = `
globalThis.__tg21 = { rec: null, polls: 0, ready: false, FS: { feed: [] } };
const si = globalThis.setInterval;
globalThis.setInterval = (f, ms, ...a) => si(f, ms === 700 ? 120 : ms, ...a);
const live = { goal: () => { globalThis.__tg21.polls++; return globalThis.__tg21.rec; }, records: () => [] };
globalThis.__wyllsDemo = { world: async () => live, section: { get: () => null, set: () => {} } };
const { startGoalHud } = await import('${SRC}permutation-gateway/demo/src/goalhud.mjs');
startGoalHud(document, { FS: globalThis.__tg21.FS, read: async () => null });
globalThis.__tg21.ready = true;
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
    if (u.pathname === BOOT) return r.fulfill({ status: 200, contentType: 'text/javascript', body: boot });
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
    globalThis.__tg21signs = 0; globalThis.__tg21stored = 0;
    const S = globalThis.SubtleCrypto?.prototype;
    if (S?.sign) { const sign = S.sign; S.sign = function (...a) { globalThis.__tg21signs++; return sign.apply(this, a); }; }
    for (const k of ['localStorage', 'sessionStorage']) { try { const st = globalThis[k], set = st.setItem.bind(st); st.setItem = (a, b) => { globalThis.__tg21stored++; return set(a, b); }; } catch { /* none */ } }
  });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(`${o}${FIXTURE}`, { waitUntil: 'load' });
  await p.waitForFunction(() => globalThis.__tg21?.ready === true, null, { timeout: 15_000 });
  return { ctx, p, errors };
}
async function show(p, rec) {
  const n = await p.evaluate(r => { globalThis.__tg21.rec = r; return globalThis.__tg21.polls; }, rec);
  await p.waitForFunction(n => globalThis.__tg21.polls >= n + 2, n, { timeout: 10_000 });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => r())));
}
const read = p => p.evaluate(() => {
  const card = document.getElementById('demo-goal'), res = document.getElementById('demo-result');
  const hit = el => { const r = el?.getBoundingClientRect(); if (!r || !r.width) return false; const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!x && el.contains(x); };
  return { any: card?.querySelector('.dg-any')?.textContent ?? null, sections: ['sci', 'eco', 'exp'].filter(k => card?.querySelector(`section.dg-${k}`)), pill: card?.querySelector('.dg-pill')?.textContent ?? null,
    result: res ? { state: res.dataset.result, path: res.dataset.path, line: res.querySelector('.dr-path')?.textContent ?? null, linePath: res.querySelector('.dr-path')?.dataset.drPath ?? null,
      h2: res.querySelector('h2')?.textContent, text: res.querySelector('.dr-path + p')?.textContent ?? null, all: res.textContent, look: hit(res.querySelector('[data-dr="look"]')), again: hit(res.querySelector('[data-demo-reset="now"]')) } : null };
});
/** A sentence with a name slot (`f(name)`) as a pattern over any name: its fixed parts, in order. */
const shape = f => new RegExp(f('\u0000').split('\u0000').map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+'));

async function view({ key, P, lang, w, h, touch, want }) {
  const G = GAMES[key], t = TEXT[lang], tag = `[${key} ${lang} ${w}x${h} view ${P}]`;
  const x = await open({ w, h, touch, lang });
  try {
    const before = viewOf(G.before, P), end = viewOf(G.end, P);
    await show(x.p, before);
    let c = await read(x.p);
    const hasSci = !!G.end.science, hasEco = !!G.end.economy, hasExp = !!G.end.exploration;
    const any = hasExp ? t.anyRule4 : hasEco ? t.anyRule3 : t.anyRule;
    check(c.any === any, `${tag} the card's any-path rule "${c.any}"`);
    check(c.sections.join() === [hasSci && 'sci', hasEco && 'eco', hasExp && 'exp'].filter(Boolean).join(), `${tag} a section per path the world plays (${c.sections})`);
    check(c.result === null, `${tag} no result screen before the result`);
    await show(x.p, end);
    c = await read(x.p);
    // #587 (path effects, owner ★ default): the economy completion banner holds the result screen until it has played
    // (turn bell wait ≤ 3 s + 2.6 s moment). Poll for the result screen up to 10 s instead of reading it once.
    for (let i = 0; !c.result && i < 40; i++) { await new Promise(r => setTimeout(r, 250)); c = await read(x.p); }
    const m = cardModel(end), rw = resultWords(m, t), won = end.result.state === 'won', r = c.result;
    check(!!r, `${tag} the result screen`);
    if (!r) return;
    check(r.state === end.result.state && r.h2 === (won ? t.won : t.lost), `${tag} ${r.h2} (${r.state})`);
    check(r.path === want.join('+') && r.linePath === want.join('+') && rw.paths.join('+') === want.join('+'), `${tag} data-path "${r.path}" = ${want.join('+')}`);
    const line = t.pathLine(want.map(k => t.pathName[k]).join(' + '));
    check(r.line === line, `${tag} the path line "${r.line}" = "${line}"`);
    // the path's own sentence(s), in the registry's order — never the castle sentence for another path
    // (fix-loop43, loop-play43 nit-1: a win shared on the same path says "on the same turn as …", never "first"; a nation
    //  that won by another path on the same turn is named after the player's sentence)
    // (recs-lp45-46, Q-FL46-1 (b): the exploration sentences say the hold — "… hold the unexplored marker for 65 turns")
    const expHold = end.exploration?.rules?.holdBells ?? 65;
    const need = end.science?.rules?.need ?? 3, paths = end.result.paths ?? [], shared = k => (paths.find(x => x.path === k)?.nations ?? []).some(n => n !== m.player);
    const own = { science: won ? [shared('science') ? n => t.wonSciTie(n, need) : () => t.wonSci(need)] : [n => t.lostSci(n, need)], economy: won ? [shared('economy') ? n => t.wonEcoTie(n) : () => t.wonEco] : [n => t.lostEco(n)],
      exploration: won ? [shared('exploration') ? n => t.wonExpTie(n, expHold) : () => t.wonExp(expHold)] : [n => t.lostExp(n, expHold)], territory: won ? [shared('territory') ? n => t.wonTextTie(n, m.need, m.hold) : () => t.wonText(m.need, m.hold)] : [n => t.lostText(n, m.need, m.hold)] };
    const also = won && paths.some(x => !x.nations.includes(m.player)) ? [shape(n => t.alsoWon(n, '\u0000')).source] : [];
    const pat = new RegExp(`^${[...want.map(k => shape(own[k][0]).source), ...also].join(' ')}$`);
    check(pat.test(r.text ?? ''), `${tag} the sentence "${r.text}" ~ ${pat}`);
    if (won && want.some(shared)) check(!/first|最初/.test(r.text ?? ''), `${tag} a shared win never says "first"`);
    if (!want.includes('territory')) check(!shape(won ? () => t.wonText(m.need, m.hold) : n => t.lostText(n, m.need, m.hold)).test(r.text ?? ''), `${tag} not the castle sentence`);
    check(!BAD.test(r.all), `${tag} no "season" / "AI" on the result screen`);
    check(c.pill === t.result(end.result.state), `${tag} the pill "${c.pill}"`);
    check(r.look && r.again, `${tag} Keep looking and Play again are on top`);
    // Keep looking: the screen goes and does not come back over later polls of the same result
    await x.p.click('#demo-result [data-dr="look"]');
    for (let i = 0; i < 4; i++) await show(x.p, end);
    c = await read(x.p);
    check(c.result === null && c.pill === t.result(end.result.state), `${tag} Keep looking: no screen, the pill stays`);
    say(`${tag} ${r.h2} · ${r.line} · "${r.text}"`);
  } finally {
    const s = await x.p.evaluate(() => [globalThis.__tg21signs, globalThis.__tg21stored]);
    check(s[0] === 0 && s[1] === 0, `${tag} nothing signed (${s[0]}), nothing stored (${s[1]})`);
    check(x.errors.length === 0, `${tag} no page error ${x.errors.slice(0, 2).join(' | ')}`);
    await x.ctx.close();
  }
}

try {
  const D1 = { w: 1280, h: 800, touch: false }, PH = { w: 390, h: 844, touch: true };
  const runs = [
    { key: 'science', P: 0, lang: 'en', ...D1, want: ['science'] },
    { key: 'science', P: 1, lang: 'ja', ...PH, want: ['science'] },
    { key: 'economy', P: 2, lang: 'en', ...PH, want: ['economy'] },
    { key: 'economy', P: 2, lang: 'ja', ...D1, want: ['economy'] },
    { key: 'economy', P: 4, lang: 'en', ...D1, want: ['territory'] },
    { key: 'economy', P: 0, lang: 'ja', ...PH, want: ['territory', 'economy'] },
    { key: 'economy', P: 0, lang: 'en', ...D1, want: ['territory', 'economy'] },
    { key: 'exploration', P: 3, lang: 'ja', ...D1, want: ['exploration'] },
    { key: 'exploration', P: 1, lang: 'en', ...PH, want: ['exploration'] },
  ];
  for (const r of runs) await view(r);
} finally {
  await browser.close();
}
check(off.length === 0, `no request left the site or the allowed sources (${off.length}) ${off.slice(0, 3).join(' ')}`);
check(nonGet.length === 0, `no request but GET (${nonGet.length})`);
console.log(fails.length ? `\n${fails.length} win-path screen check(s) FAILED (${oks} ok)` : `\nall win-path screen checks passed (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
