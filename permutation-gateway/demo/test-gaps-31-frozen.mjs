#!/usr/bin/env node
// test-gaps-31 (#421 fix-loop46): after a result the goal card's unexplored-marker part stands as it was at the result's
// turn — in the BROWSER, over the built page, through 60 turns of "Keep looking" and a reload.
//
//   node test-gaps-31-frozen.mjs --dir dist-pages [--origin https://r0ze998.github.io --prefix /wylls/]
//
// What no key-free CI check saw: #421's tests render hand-made records in Node, and its browser check (smoke-exploration
// --after) joins and signs, so it runs in key-tests only. Here the page is the BUILT game page with every <script>
// removed (as test-gaps-21-paths.mjs): one module starts the real goal card (goalhud.mjs startGoalHud) over a world stub
// whose goal() returns the record this script sets. The records are five real games of the demo's world played here in
// Node (keyless createLive, demo/goal-playtest.mjs game() with `after`: the player keeps playing 60 turns past the
// result), all four paths on, one ending by each path — flag castles, science, great work, the unexplored marker (a
// contested one: Dunmar's; and Borealis' own). Per view (the winner and a loser of each, EN + JA, phone + desktop):
// the result screen → Keep looking → every one of the 60 turns' records polled by the card: the marker part's text, its
// end line ("At the end, X held the marker: n / 65 turns."), `data-dg-exp` and the map-free card all as at the result,
// never a count past 65, no march advice ("To march: …"), no "keep sending troops", no way-there line, and with a march
// drafted (#mc-title on the page) no march button to the marker. Then the page is loaded again over the last record:
// the result screen comes back (Keep looking lasts until the page is loaded again), and after Keep looking the marker
// part is still the result's. Only GET to the site; nothing signed, nothing stored; the browser starts muted.
import { chromium } from 'playwright-core';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { game } from './goal-playtest.mjs';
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
const SRC_OK = ['permutation-gateway/demo/src/', 'permutation-server/web/', 'permutation-gateway/screens/demoeconomy.mjs', 'permutation-gateway/screens/demogoal.mjs', 'permutation-gateway/screens/rules.mjs', 'permutation-gateway/screens/demowin.mjs', 'permutation-gateway/screens/demopot.mjs'];   // (fix-450: goalhud.mjs reads the science rate from rules.mjs and NATION_PATHS from demowin.mjs, #450)   // (fix-loop40 #389: goalhud.mjs reads progressOf from demogoal.mjs, pure; as test-gaps-16/18/19)   // (Pot PR 1: goalhud.mjs's pothud.mjs reads USDC_UNIT from demopot.mjs — pure, no imports)
const o = new URL(opt.origin).origin, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const FIXTURE = `${pre}frontier/test-gaps-31-frozen.html`, BOOT = `${pre}__tg31/boot.mjs`, SRC = `${pre}__src/`;
const BAD = /season|シーズン|\bAI\b/i;
const AFTER = 60, HOLD = 65;

// ------------------------------------------------------------------ five real games (Node, keyless), 60 turns past the result
// (econ-escort, owner Q-EL-1/2: the worlds without the player's escort:200 lever — the Cinder/Ember tie is what this reads;
//  the escorted page is test/web-frontier-econ-levers.test.mjs)
const ALL = { science: true, economy: { levers: ['none'] }, exploration: true };
async function play(args) {
  const recs = [];
  await game({ ...args, ...ALL, turns: 400, after: AFTER, onLook: live => recs.push(live.goal()) });
  const after = recs.filter(g => g.result);
  if (!after.length) throw new Error('no result');
  return { before: recs.filter(g => !g.result).at(-1), after, end: after[0].result };
}
const GAMES = {
  castles: await play({ nation: 3, strategy: 'active', set: {} }),
  science: await play({ nation: 0, strategy: 'idle', set: {} }),
  economy: await play({ nation: 2, strategy: 'economy', set: {} }),
  marker: await play({ nation: 1, strategy: 'explore', expOpts: { reinforce: 1e9 } }),
  markerOwn: await play({ nation: 1, strategy: 'explore' }),
};
const pathsOf = g => g.end.paths.map(p => p.path).join('+');
check(pathsOf(GAMES.castles) === 'territory' && pathsOf(GAMES.science) === 'science' && pathsOf(GAMES.economy) === 'territory+economy' && pathsOf(GAMES.marker) === 'exploration' && pathsOf(GAMES.markerOwn) === 'exploration',
  `the games ended by each path (${Object.values(GAMES).map(pathsOf)})`);
for (const [k, G] of Object.entries(GAMES)) check(G.after.length >= 50 && G.after.at(-1).turn - G.end.bell >= 50, `${k}: ${G.after.length} records after the result, the last ${G.after.at(-1).turn - G.end.bell} turns on`);
check(GAMES.science.after.at(-1).exploration.held > HOLD, `the world's raw marker count ran on past the hold (science game: ${GAMES.science.after.at(-1).exploration.held} / ${HOLD})`);
/** The game seen from nation P (the record's player and its result, as the world writes them for its player). */
const viewOf = (g, P) => ({ ...g, player: P, result: g.result ? { ...g.result, state: g.result.nations.includes(P) ? 'won' : 'lost' } : null });

// ------------------------------------------------------------------ the page
const shell = (await readFile(join(D, 'frontier', 'index.html'), 'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  // (fix-loop43: the load cover goes with the scripts — the page bundle takes it away, src/loadcover.mjs)
  .replace(/<style id="demo-cover-css">[\s\S]*?<\/style>/, '').replace(/<div id="demo-cover"[\s\S]*?<\/p><\/div>/, '');
check(shell.includes('id="feed"') && !/<script/i.test(shell), 'the built game page, with no script left in the copy');
const page = lang => shell.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`).replace('</body>', `<script type="module" src="${BOOT}"></script></body>`);
const boot = `
globalThis.__tg31 = { rec: null, polls: 0, ready: false, FS: { feed: [] } };
const si = globalThis.setInterval;
globalThis.setInterval = (f, ms, ...a) => si(f, ms === 700 ? 120 : ms, ...a);
const live = { goal: () => { globalThis.__tg31.polls++; return globalThis.__tg31.rec; }, records: () => [] };
globalThis.__wyllsDemo = { world: async () => live, section: { get: () => null, set: () => {} } };
const { startGoalHud } = await import('${SRC}permutation-gateway/demo/src/goalhud.mjs');
startGoalHud(document, { FS: globalThis.__tg31.FS, read: async () => null });
globalThis.__tg31.ready = true;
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
    globalThis.__tg31signs = 0; globalThis.__tg31stored = 0;
    const S = globalThis.SubtleCrypto?.prototype;
    if (S?.sign) { const sign = S.sign; S.sign = function (...a) { globalThis.__tg31signs++; return sign.apply(this, a); }; }
    for (const k of ['localStorage', 'sessionStorage']) { try { const st = globalThis[k], set = st.setItem.bind(st); st.setItem = (a, b) => { globalThis.__tg31stored++; return set(a, b); }; } catch { /* none */ } }
  });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(`${o}${FIXTURE}`, { waitUntil: 'load' });
  await p.waitForFunction(() => globalThis.__tg31?.ready === true, null, { timeout: 15_000 });
  return { ctx, p, errors };
}
async function show(p, rec) {
  const n = await p.evaluate(r => { globalThis.__tg31.rec = r; return globalThis.__tg31.polls; }, rec);
  await p.waitForFunction(n => globalThis.__tg31.polls >= n + 2, n, { timeout: 10_000 });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => r())));
}
const read = p => p.evaluate(() => {
  const card = document.getElementById('demo-goal'), exp = card?.querySelector('section.dg-exp'), res = document.getElementById('demo-result');
  return { status: exp?.querySelector('[data-dg-exp-holder]')?.textContent ?? null, exp: exp?.textContent ?? null, expHtml: exp?.innerHTML ?? null, dgExp: card?.querySelector('[data-dg-exp]')?.dataset.dgExp ?? null, card: card?.textContent ?? '',
    goButtons: card?.querySelectorAll('[data-dg-exp-go], [data-dg-exp-stop]').length ?? 0, pill: card?.querySelector('.dg-pill')?.textContent ?? null,
    result: res ? res.dataset.result : null };
});
const past = new RegExp(`\\b(?:6[6-9]|[7-9]\\d|1\\d\\d) ?/ ?${HOLD}\\b`);

async function view({ key, P, lang, w, h, touch }) {
  const G = GAMES[key], t = TEXT[lang], tag = `[${key} ${lang} ${w}x${h} view ${P}]`;
  let x = await open({ w, h, touch, lang });
  try {
    await show(x.p, viewOf(G.before, P));
    let c = await read(x.p);
    check(c.result === null && c.exp !== null, `${tag} before the result: the marker part, no result screen`);
    const first = viewOf(G.after[0], P), state = first.result.state;
    await show(x.p, first);
    c = await read(x.p);
    // #587: the economy completion banner holds the result screen (bell wait ≤ 3 s + 2.6 s moment) — poll up to 10 s.
    for (let i = 0; c.result !== state && i < 40; i++) { await new Promise(r => setTimeout(r, 250)); c = await read(x.p); }
    check(c.result === state, `${tag} the result screen (${c.result})`);
    const frozen = c.exp, dgExp = c.dgExp, endLine = c.status;
    check(frozen !== null && frozen.includes(t.expEnd('\u0001', 0, HOLD).split('\u0001')[0]), `${tag} the end line at the result: "${frozen}"`);
    check(!past.test(frozen ?? '') && Number(dgExp) <= HOLD, `${tag} at most ${HOLD} at the result (data-dg-exp ${dgExp})`);
    await x.p.click('#demo-result [data-dr="look"]');
    let bad = 0, draftedAt = Math.floor(G.after.length / 2);
    for (let i = 1; i < G.after.length; i++) {
      const g = viewOf(G.after[i], P), at = `${tag} +${g.turn - G.end.bell} (raw ${g.exploration.holder ?? '-'}:${g.exploration.held})`;
      if (i === draftedAt) await x.p.evaluate(() => { const d = document.createElement('div'); d.id = 'mc-title'; d.hidden = true; document.body.append(d); });
      if (i === draftedAt + 4) await x.p.evaluate(() => document.getElementById('mc-title')?.remove());
      await show(x.p, g);
      c = await read(x.p);
      const ok = [
        [c.exp === frozen, `the marker part "${c.exp}" ≠ at the result "${frozen}"`],
        [c.dgExp === dgExp, `data-dg-exp ${c.dgExp} ≠ ${dgExp}`],
        [!past.test(c.card), 'a count past the hold on the card'],
        [!c.card.includes(t.expHowto) && !c.card.includes(t.expYouHold) && !c.card.includes(t.howto), 'march advice / "keep sending troops" on the card'],
        [!/data-dg-exp-legs|dg-rival/.test(c.expHtml ?? ''), 'a way-there line or a racing rival line in the marker part'],
        [c.goButtons === 0, `${c.goButtons} march button(s) to the marker`],
        [c.result === null && c.pill === t.result(state), `the result screen back (${c.result}) or the pill "${c.pill}"`],
        [!BAD.test(c.card), '"season" / "AI" on the card'],
      ];
      for (const [k, why] of ok) if (!k) { bad++; check(false, `${at} ${why}`); }
    }
    check(bad === 0, `${tag} ${G.after.length - 1} turns of Keep looking: the marker part as at the result, no march suggestion (a march drafted at +${G.after[draftedAt].turn - G.end.bell})`);
    // load the page again over the last record (the demo's save makes the same world again: its record is this one)
    const last = viewOf(G.after.at(-1), P);
    await x.p.reload({ waitUntil: 'load' });
    await x.p.waitForFunction(() => globalThis.__tg31?.ready === true, null, { timeout: 15_000 });
    await show(x.p, last);
    c = await read(x.p);
    check(c.result === state, `${tag} reload: the result is kept (screen ${c.result}, Keep looking lasts until the page is loaded again)`);
    await x.p.click('#demo-result [data-dr="look"]');
    await show(x.p, last);
    c = await read(x.p);
    check(c.exp === frozen && c.dgExp === dgExp && c.result === null, `${tag} reload: the marker part still as at the result ("${c.exp}")`);
    check(!c.card.includes(t.expHowto) && !c.card.includes(t.expYouHold) && !past.test(c.card), `${tag} reload: no march advice, no count past ${HOLD}`);
    say(`${tag} ${state} · "${endLine}" through +${G.after.at(-1).turn - G.end.bell} and a reload`);
  } finally {
    const s = await x.p.evaluate(() => [globalThis.__tg31signs, globalThis.__tg31stored]);
    check(s[0] === 0 && s[1] === 0, `${tag} nothing signed (${s[0]}), nothing stored (${s[1]})`);
    check(x.errors.length === 0, `${tag} no page error ${x.errors.slice(0, 2).join(' | ')}`);
    await x.ctx.close();
  }
}

try {
  const D1 = { w: 1280, h: 800, touch: false }, PH = { w: 390, h: 844, touch: true }, PS = { w: 375, h: 667, touch: true }, DW = { w: 1440, h: 900, touch: false };
  const runs = [
    { key: 'castles', P: 3, lang: 'en', ...D1 }, { key: 'castles', P: 0, lang: 'ja', ...PH },
    { key: 'science', P: 1, lang: 'ja', ...DW }, { key: 'science', P: 0, lang: 'en', ...PS },
    { key: 'economy', P: 2, lang: 'en', ...PH }, { key: 'economy', P: 5, lang: 'ja', ...D1 },
    { key: 'marker', P: 3, lang: 'ja', ...PS }, { key: 'marker', P: 1, lang: 'en', ...DW },
    { key: 'markerOwn', P: 1, lang: 'en', ...PH }, { key: 'markerOwn', P: 4, lang: 'ja', ...D1 },
  ];
  for (const r of runs) await view(r);
} finally {
  await browser.close();
}
check(off.length === 0, `no request left the site or the allowed sources (${off.length}) ${off.slice(0, 3).join(' ')}`);
check(nonGet.length === 0, `no request but GET (${nonGet.length})`);
console.log(fails.length ? `\n${fails.length} frozen-card check(s) FAILED (${oks} ok)` : `\nall frozen-card checks passed (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
