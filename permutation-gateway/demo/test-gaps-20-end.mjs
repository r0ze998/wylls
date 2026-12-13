#!/usr/bin/env node
// test-gaps-20 (#373 demo-endgame-notices, verify-pr373): the walletless demo's end of a game and the reload's castle
// notice, in a real browser, through the goal card's own poll (goalhud.mjs startGoalHud) — what #373's unit test checks
// as pure functions and pinned source lines, and test-gaps-18-goal never presses:
//
//   node test-gaps-20-end.mjs --dir dist-pages [--origin https://r0ze998.github.io --prefix /wylls/]
//
//   K  Q-LP38-1 (a) "Keep looking": a real press on the result screen's "Keep looking" removes it, and it stays away on
//      every later poll of the same result; the card then keeps the result — its pill is "You lost/won — Play again"
//      (a data-demo-reset="now" button, on screen and on top), the result line (.dg-ended, the same words as before the
//      press), no rival line, no "how to" line
//   A  "Play again" from each of its three doors reaches the demo's reset (a data-demo-reset="now" click): the result
//      screen's button, the card's pill, and the page guide's data-act="demo-again" (goalhud makes the reset press); the
//      guide's door does nothing before a result
//   S  Q-V365-1 (b) the save's `goal` section through the card's poll: the page writes what it told; a reload whose
//      section holds the record before a castle of the view's nation was lost tells that loss ONCE (with its turn) and
//      writes the new record; a second reload tells nothing; a section of another nation or game, a newer v, or none at
//      all (an older save) tells nothing old
// The page is the BUILT game page with every <script> removed (as test-gaps-18-goal): only goalhud.mjs runs, from the
// repo's sources, over a world stub whose goal() returns the record set here — real records of the demo's world played
// in Node (screens/liveworld.mjs createLive, keyless, the player passive). Nothing is signed, no key, nothing stored in
// the browser (the save's section is a stub that this script reads and writes).
import { chromium } from 'playwright-core';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { TEXT } from './src/goalhud.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
} });
const fails = [];
let oks = 0;
const check = (ok, what) => { if (ok) oks++; else { console.log(`FAIL ${what}`); fails.push(what); } };
const say = what => console.log(`ok   ${what}`);
const D = resolve(opt.dir) + sep, REPO = fileURLToPath(new URL('../../', import.meta.url));
const SRC_OK = ['permutation-gateway/demo/src/', 'permutation-server/web/', 'permutation-gateway/screens/demoeconomy.mjs', 'permutation-gateway/screens/demogoal.mjs', 'permutation-gateway/screens/rules.mjs', 'permutation-gateway/screens/demowin.mjs', 'permutation-gateway/screens/demopot.mjs'];   // (fix-450: goalhud.mjs reads the science rate from rules.mjs and NATION_PATHS from demowin.mjs, #450)   // (fix-loop40 #389: goalhud.mjs reads progressOf from demogoal.mjs, pure; as test-gaps-16/18/19)   // (merge-queue-1: item ㉑ economy, #382 — goalhud.mjs reads the great work's load rule from it, as test-gaps-16/18/19 allow)   // (Pot PR 1: goalhud.mjs's pothud.mjs reads USDC_UNIT from demopot.mjs — pure, no imports)
const o = new URL(opt.origin).origin, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const FIXTURE = `${pre}frontier/test-gaps-20-end.html`, BOOT = `${pre}__tg20/boot.mjs`, SRC = `${pre}__src/`;
const SEASON = /season|シーズン/i;

// ------------------------------------------------------------------ a real game (Node, keyless; test-gaps-18-goal's)
async function game(nation) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    travelers: true, camps: true, goal: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4000);
  if (!live.testPlay.join(nation).ok) throw new Error('join');
  const recs = [];
  for (let k = 0; k < 400; k++) { step(12_000); const g = live.goal(); recs.push(g); if (g.result) { step(12_000); recs.push(live.goal()); break; } }
  return recs;
}
const viewOf = (g, P) => ({ ...g, player: P, leader: (P + 2) % 6, result: g.result ? { ...g.result, state: g.result.nations.includes(P) ? 'won' : 'lost' } : null });

// ------------------------------------------------------------------ the page
const shell = (await readFile(join(D, 'frontier', 'index.html'), 'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  // (fix-loop43: the load cover goes with the scripts — the page bundle takes it away, src/loadcover.mjs)
  .replace(/<style id="demo-cover-css">[\s\S]*?<\/style>/, '').replace(/<div id="demo-cover"[\s\S]*?<\/p><\/div>/, '');
check(shell.includes('id="feed"') && !/<script/i.test(shell), 'the built game page, with no script left in the copy');
const page = lang => shell.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`).replace('</body>', `<script type="module" src="${BOOT}"></script></body>`);
// (the section stub: get() answers what this script put in __tg20sec before any script; set() is recorded for it to read)
const boot = `
globalThis.__tg20 = { rec: null, polls: 0, ready: false, FS: { feed: [] }, sets: [], resets: 0 };
document.addEventListener('click', e => { if (e.target?.closest?.('[data-demo-reset="now"]')) globalThis.__tg20.resets++; }, true);
const si = globalThis.setInterval;
globalThis.setInterval = (f, ms, ...a) => si(f, ms === 700 ? 120 : ms, ...a);
const live = { goal: () => { globalThis.__tg20.polls++; return globalThis.__tg20.rec; }, records: () => [] };
const sec = globalThis.__tg20sec;
globalThis.__wyllsDemo = { world: async () => live, section: sec === undefined ? undefined : { get: k => (k === 'goal' ? JSON.parse(JSON.stringify(sec)) : null), set: (k, v) => { globalThis.__tg20.sets.push([k, JSON.parse(JSON.stringify(v))]); } } };
const { startGoalHud } = await import('${SRC}permutation-gateway/demo/src/goalhud.mjs');
startGoalHud(document, { FS: globalThis.__tg20.FS, read: async () => null });
globalThis.__tg20.ready = true;
`;

const off = [], nonGet = [];
const browser = await chromium.launch(muted());
/** section: undefined = the page has no save section API at all; null = a save without the `goal` section; else its value. */
async function open({ w, h, touch, lang }, section = null) {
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
  await ctx.addInitScript(s => {
    if (s !== '__none__') globalThis.__tg20sec = s;
    globalThis.__tg20signs = 0; globalThis.__tg20stored = 0;
    const S = globalThis.SubtleCrypto?.prototype;
    if (S?.sign) { const sign = S.sign; S.sign = function (...a) { globalThis.__tg20signs++; return sign.apply(this, a); }; }
    for (const k of ['localStorage', 'sessionStorage']) { try { const st = globalThis[k], set = st.setItem.bind(st); st.setItem = (a, b) => { globalThis.__tg20stored++; return set(a, b); }; } catch { /* none */ } }
  }, section === undefined ? '__none__' : section);
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(`${o}${FIXTURE}`, { waitUntil: 'load' });
  await p.waitForFunction(() => globalThis.__tg20?.ready === true, null, { timeout: 15_000 });
  return { ctx, p, errors, touch };
}
async function show(p, rec, polls = 2) {
  const n = await p.evaluate(r => { globalThis.__tg20.rec = r; return globalThis.__tg20.polls; }, rec);
  await p.waitForFunction(([n, k]) => globalThis.__tg20.polls >= n + k, [n, polls], { timeout: 10_000 });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => r())));
}
const press = async (x, sel) => { const l = x.p.locator(sel).first(); if (x.touch) await l.tap(); else await l.click(); };
const readCard = p => p.evaluate(() => {
  const card = document.getElementById('demo-goal'), pill = card?.querySelector('.dg-pill'), r = pill?.getBoundingClientRect();
  const hit = r && r.width > 0 ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
  const res = document.getElementById('demo-result'), ended = card?.querySelector('.dg-ended');
  return { hidden: !card || card.hidden, pill: pill?.textContent ?? null, pillReset: pill?.getAttribute('data-demo-reset') ?? null, pillTag: pill?.tagName ?? null, pillOnTop: !!hit && (hit === pill || pill.contains(hit)),
    ended: ended ? { state: ended.dataset.dgEnded, text: ended.textContent } : null, rivals: card?.querySelectorAll('.dg-rival').length ?? 0, muted: [...(card?.querySelectorAll('.dg-muted') ?? [])].map(e => e.textContent),
    text: card?.textContent ?? '', result: res ? { state: res.dataset.result, h2: res.querySelector('h2')?.textContent } : null, resets: globalThis.__tg20.resets,
    feed: globalThis.__tg20.FS.feed.map(x => ({ id: String(x.id), en: x.words?.en, ja: x.words?.ja })), sets: globalThis.__tg20.sets };
});
async function finish({ ctx, p, errors }, tag) {
  const s = await p.evaluate(() => [globalThis.__tg20signs, globalThis.__tg20stored]);
  check(s[0] === 0, `${tag} nothing signed (${s[0]})`);
  check(s[1] === 0, `${tag} nothing stored in the browser (${s[1]} writes)`);
  check(errors.length === 0, `${tag} no page error ${errors.slice(0, 2).join(' | ')}`);
  await ctx.close();
}
const lostKeys = feed => feed.flatMap(f => f.id.replace(/^dg:/, '').split('+')).filter(k => k.startsWith('lost:'));

async function run({ nation, P, lang, w, h, touch }) {
  const recs = (await game(nation)).map(g => viewOf(g, P));
  const t = TEXT[lang], view = { w, h, touch, lang }, tag = `[${lang} ${w}x${h} game ${nation} view ${P}]`;
  const iRes = recs.findIndex(g => g.result), res = recs[iRes], state = res.result.state;
  const before = recs.slice(Math.max(0, iRes - 3), iRes);
  // ---------------------------------------------------------------- K + A (the pill, the guide's door)
  {
    const x = await open(view);
    // the guide's door before a result: nothing
    await show(x.p, before[0]);
    await x.p.evaluate(() => { const b = document.createElement('button'); b.type = 'button'; b.id = 'tg20-again'; b.setAttribute('data-act', 'demo-again'); b.textContent = 'again'; b.style.cssText = 'position:fixed;left:0;bottom:0;z-index:2147483647'; document.body.appendChild(b); });
    await press(x, '#tg20-again');
    check((await readCard(x.p)).resets === 0, `${tag} A the guide's "Play again" does nothing before a result`);
    for (const g of before) await show(x.p, g);
    await show(x.p, res);
    let c = await readCard(x.p);
    // #587: the economy completion banner holds the result screen (bell wait ≤ 3 s + 2.6 s moment) — poll up to 10 s.
    for (let i = 0; c.result?.state !== state && i < 40; i++) { await new Promise(r => setTimeout(r, 250)); c = await readCard(x.p); }
    check(c.result?.state === state && c.result?.h2 === (state === 'won' ? t.won : t.lost), `${tag} K the result screen ${JSON.stringify(c.result)}`);
    const endedBefore = c.ended;
    check(endedBefore?.state === state && endedBefore.text.length > 20 && !SEASON.test(endedBefore.text), `${tag} K the result line under the result screen ${JSON.stringify(endedBefore)}`);
    await press(x, '#demo-result [data-dr="look"]');
    await x.p.waitForFunction(() => !document.getElementById('demo-result'), null, { timeout: 5000 }).catch(() => {});
    for (let k = 0; k < 4; k++) await show(x.p, k % 2 ? recs[iRes + 1] ?? res : res);
    c = await readCard(x.p);
    check(c.result === null, `${tag} K after "Keep looking" the result screen stays away over ${4 * 2}+ polls (${JSON.stringify(c.result)})`);
    check(!c.hidden && c.pill === t.result(state) && c.pillTag === 'BUTTON' && c.pillReset === 'now', `${tag} K the card's pill "${c.pill}" = "${t.result(state)}", the Play again button`);
    check(c.pillOnTop, `${tag} K the pill is on screen and on top`);
    check(c.ended && c.ended.state === state && c.ended.text === endedBefore.text, `${tag} K the result line kept: "${c.ended?.text}"`);
    check(c.rivals === 0, `${tag} K no rival line after the result (${c.rivals})`);
    check(!c.muted.includes(t.howto), `${tag} K no "how to" line after the result`);
    check(!SEASON.test(c.text), `${tag} K no "season"`);
    await press(x, '#demo-goal .dg-pill');
    check((await readCard(x.p)).resets === 1, `${tag} A the card's pill presses the demo's reset once`);
    await press(x, '#tg20-again');
    check((await readCard(x.p)).resets === 2, `${tag} A the guide's "Play again" presses the demo's reset once after the result`);
    say(`${tag} K/A Keep looking → the card keeps "${c.pill}" and "${c.ended?.text.slice(0, 40)}…"; pill + guide reach the reset`);
    await finish(x, `${tag} K`);
    // the result screen's own Play again
    const y = await open(view);
    await show(y.p, before.at(-1)); await show(y.p, res);
    await press(y, '#demo-result button[data-demo-reset="now"]');
    check((await readCard(y.p)).resets === 1, `${tag} A the result screen's "Play again" presses the demo's reset`);
    await finish(y, `${tag} A`);
  }
  // ---------------------------------------------------------------- S (the save's section, through the poll)
  // a record where a castle the view's nation held at the record before is held by another nation now
  const iLoss = recs.findIndex((g, i) => i > 0 && !g.result && g.posted !== null && g.posted !== undefined && recs[i - 1].posted !== null && recs[i - 1].posted !== undefined
    && g.castles.some(k => { const was = recs[i - 1].castles.find(y => y.nation === k.nation); return was?.holder === P && k.holder !== P && k.holder !== null; }));
  if (iLoss < 0) { say(`${tag} S no castle of view ${P} lost in this game: skipped`); return { s: 0 }; }
  const pre = recs[iLoss - 1], now = recs[iLoss + 1] && !recs[iLoss + 1].result ? recs[iLoss + 1] : recs[iLoss];
  const keys = now.castles.filter(k => { const was = pre.castles.find(y => y.nation === k.nation); return was?.holder === P && k.holder !== P && k.holder !== null; }).map(k => `lost:${k.nation}:${k.since}`);
  // page 1: plays to the record before the loss; what it told is written to the section
  const a = await open(view);
  await show(a.p, recs[Math.max(0, iLoss - 4)]); await show(a.p, pre);
  const sa = await readCard(a.p);
  const saved = sa.sets.at(-1);
  // (written when what it holds changed — castles, progress, result: its turn is the first record with these castles)
  const holders = g => JSON.stringify((g?.castles ?? []).map(k => [k.nation, k.holder, Number(k.since)]));
  check(saved?.[0] === 'goal' && saved[1]?.v === 1 && saved[1]?.turn <= pre.turn && holders(saved[1]) === holders(pre), `${tag} S the page writes its told record to the save's goal section (turn ${saved?.[1]?.turn} ≤ ${pre.turn}, the same castles; ${sa.sets.length} writes)`);
  check(lostKeys(sa.feed).length === 0, `${tag} S nothing lost told before the loss`);
  await finish(a, `${tag} S1`);
  // page 2 (the reload): the loss since is told once, with its turn, and the new record written
  const b = await open(view, saved?.[1] ?? null);
  await show(b.p, now); await show(b.p, now);
  const sb = await readCard(b.p);
  const told = lostKeys(sb.feed);
  check(told.sort().join() === keys.sort().join(), `${tag} S after a reload the loss is told once: ${JSON.stringify(told)} = ${JSON.stringify(keys)}`);
  for (const key of keys) {
    const f = sb.feed.find(x => x.id.replace(/^dg:/, '').split('+').includes(key)) ?? {}, since = key.split(':')[2];
    check(String(f.en).includes(`(turn ${since})`) && String(f.ja).includes(`（ターン ${since}）`), `${tag} S ${key} says the turn it changed hands: "${f.en}"`);
  }
  const saved2 = sb.sets.at(-1);
  check(saved2?.[1]?.turn === now.turn && holders(saved2[1]) === holders(now), `${tag} S the reload writes the record it told (turn ${saved2?.[1]?.turn})`);
  await finish(b, `${tag} S2`);
  // page 3: reloaded again over the same record — nothing told
  const c3 = await open(view, saved2?.[1] ?? null);
  await show(c3.p, now); await show(c3.p, now);
  check(lostKeys((await readCard(c3.p)).feed).length === 0, `${tag} S a second reload tells nothing`);
  await finish(c3, `${tag} S3`);
  // pages 4–7: another nation's section, another game's, a newer v, an older save (no section; no section API)
  const variants = [['another nation', { ...saved[1], player: (P + 1) % 6 }], ['another game (posted)', { ...saved[1], posted: Number(saved[1].posted) + 1 }], ['a newer v', { ...saved[1], v: 2 }], ['no goal section (older save)', null], ['no section API', undefined]];
  for (const [what, s] of variants) {
    const v = await open(view, s);
    await show(v.p, now); await show(v.p, now);
    const fv = await readCard(v.p);
    check(lostKeys(fv.feed).length === 0, `${tag} S ${what}: nothing old told (${lostKeys(fv.feed)})`);
    if (s !== undefined) check(fv.sets.at(-1)?.[1]?.turn === now.turn, `${tag} S ${what}: the section is written again`);
    await finish(v, `${tag} S ${what}`);
  }
  say(`${tag} S reload at turn ${now.turn}: ${keys.join(', ')} told once; again, and 5 other saves: nothing`);
  return { s: keys.length };
}

try {
  // game 2 (the player Cinder, passive): Cinder's view (2) has its own castle taken and the defeat; Ember (4) wins.
  // game 0: Cinder (2) wins — its view has the victory; Aster's view (0) loses.
  const runs = [
    { nation: 2, P: 2, lang: 'en', w: 1280, h: 800, touch: false },
    { nation: 2, P: 2, lang: 'ja', w: 390, h: 844, touch: true },
    { nation: 0, P: 2, lang: 'ja', w: 1280, h: 800, touch: false },
    { nation: 0, P: 0, lang: 'en', w: 390, h: 844, touch: true },
  ];
  let s = 0;
  for (const r of runs) s += (await run(r)).s;
  check(s >= 2, `the runs covered a reload after a loss (${s} castles)`);
} finally {
  await browser.close();
}
check(off.length === 0, `no request left the site or the allowed sources (${off.length}) ${off.slice(0, 3).join(' ')}`);
check(nonGet.length === 0, `no request but GET (${nonGet.length})`);
console.log(fails.length ? `\n${fails.length} end-of-game check(s) FAILED (${oks} ok)` : `\nall test-gaps-20 end-of-game checks passed (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
