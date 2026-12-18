#!/usr/bin/env node
// test-gaps-32 (#389 fix-loop40, #426 fix-loop47): after a result the WHOLE goal card stands as the game was judged — in
// the BROWSER, over the built page, through the goal card's own poll (startGoalHud), 60 turns of "Keep looking", changes
// made after the result, a reload, and Play again.
//
//   node test-gaps-32-card.mjs --dir dist-pages [--origin https://r0ze998.github.io --prefix /wylls/] [--shots DIR]
//
// What no key-free CI check saw: #389's tests render hand-made records through the pure functions, and
// test-gaps-31-frozen.mjs reads the marker part only (which main's markerAt freezes inside the model). The page's own
// steps — the castles / science / great work taken ONCE at the first record with the result (startGoalHud warn()), every
// later record shown through frozenRecord (render()), the end section written to the save and read back after a reload,
// the chronicle's end line pushed to FS.demoCastles once, all of it dropped for a new world — ran in no job: the verifier
// and the merger of #389 checked them by hand (their vfreeze script, evidence only). This is that check, in CI.
// The page is the BUILT game page with every <script> removed (as test-gaps-21-paths / -31-frozen): one module starts the
// real goal card over a world stub whose goal() returns the record this script sets; the save's section is the browser's
// localStorage (so a reload reads what the card wrote). The records are five real games of the demo's world played here
// in Node (keyless createLive, demo/goal-playtest.mjs game(), `after` 60), one ending by each path. Per view (a winner or
// a loser of each game, EN + JA, phones + desktop):
//   before the result nothing is frozen and rival lines stand → the result: every part's frozen mark = the result's turn,
//   no rival line, no button that orders → Keep looking → 60 turns of records: the card's text but "Since then" byte-
//   identical to the result's → a record with a castle taken, a tech learned, the own great work grown and the marker taken AFTER
//   the result: the card the same, those on "Since then" → the page loaded again over it: the same card and the same line → the
//   chronicle got exactly one end line, naming the path that won → Play again (a new world): nothing frozen.
// Only GET to the site; nothing signed; the browser starts muted.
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
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
} });
const fails = [];
let oks = 0;
const check = (ok, what) => { if (ok) oks++; else { console.log(`FAIL ${what}`); fails.push(what); } };
const say = what => console.log(`     ${what}`);
const D = resolve(opt.dir) + sep, REPO = fileURLToPath(new URL('../../', import.meta.url));
const SRC_OK = ['permutation-gateway/demo/src/', 'permutation-server/web/', 'permutation-gateway/screens/demoeconomy.mjs', 'permutation-gateway/screens/demogoal.mjs', 'permutation-gateway/screens/rules.mjs', 'permutation-gateway/screens/demowin.mjs', 'permutation-gateway/screens/demopot.mjs'];   // (fix-450: goalhud.mjs reads the science rate from rules.mjs and NATION_PATHS from demowin.mjs, #450)   // (fix-loop40 #389: goalhud.mjs reads progressOf from demogoal.mjs, pure; as test-gaps-16/18/19)   // (Pot PR 1: goalhud.mjs's pothud.mjs reads USDC_UNIT from demopot.mjs — pure, no imports)
const o = new URL(opt.origin).origin, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const FIXTURE = `${pre}frontier/test-gaps-32-card.html`, BOOT = `${pre}__tg32/boot.mjs`, SRC = `${pre}__src/`;
const BAD = /season|シーズン|\bAI\b/i;
import { mkdirSync } from 'node:fs';
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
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
globalThis.__tg32 = { rec: null, polls: 0, ready: false, FS: { feed: [] } };
const si = globalThis.setInterval;
globalThis.setInterval = (f, ms, ...a) => si(f, ms === 700 ? 120 : ms, ...a);
const mk = () => ({ goal: () => { globalThis.__tg32.polls++; return globalThis.__tg32.rec; }, records: () => [] });
let live = mk();
globalThis.__tg32.newWorld = () => { live = mk(); };
globalThis.__wyllsDemo = { world: async () => live, section: { get: k => { try { return JSON.parse(localStorage.getItem('vx-'+k)); } catch { return null; } }, set: (k, v) => { localStorage.setItem('vx-'+k, JSON.stringify(v)); globalThis.__tg32.sets = (globalThis.__tg32.sets||0)+1; } } };
const { startGoalHud } = await import('${SRC}permutation-gateway/demo/src/goalhud.mjs');
startGoalHud(document, { FS: globalThis.__tg32.FS, read: async () => null });
globalThis.__tg32.ready = true;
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
    globalThis.__tg32signs = 0; globalThis.__tg32stored = 0;
    const S = globalThis.SubtleCrypto?.prototype;
    if (S?.sign) { const sign = S.sign; S.sign = function (...a) { globalThis.__tg32signs++; return sign.apply(this, a); }; }
    for (const k of ['localStorage', 'sessionStorage']) { try { const st = globalThis[k], set = st.setItem.bind(st); st.setItem = (a, b) => { globalThis.__tg32stored++; return set(a, b); }; } catch { /* none */ } }
  });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(`${o}${FIXTURE}`, { waitUntil: 'load' });
  await p.waitForFunction(() => globalThis.__tg32?.ready === true, null, { timeout: 15_000 });
  return { ctx, p, errors };
}
async function show(p, rec) {
  const n = await p.evaluate(r => { globalThis.__tg32.rec = r; return globalThis.__tg32.polls; }, rec);
  await p.waitForFunction(n => globalThis.__tg32.polls >= n + 2, n, { timeout: 10_000 });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => r())));
}

const read = p => p.evaluate(() => {
  const card = document.getElementById('demo-goal'), res = document.getElementById('demo-result');
  const clone = card ? card.cloneNode(true) : null;
  clone?.querySelectorAll('.dg-since').forEach(e => e.remove());
  // (fix-rwp, owner Q-RWP-1 (a): after "Keep looking" the card offers "Show the result" — a way back to the screen, not a
  //  count; the card as judged is the rest)
  clone?.querySelectorAll('.dg-reopen').forEach(e => e.remove());
  const btns = card ? [...card.querySelectorAll('button')].map(b => b.getAttribute('data-act') || b.getAttribute('data-dg') || (b.hasAttribute('data-dg-exp-go') ? 'exp-go' : '') || (b.hasAttribute('data-dg-raid') ? 'raid' : '') || b.className || b.textContent.trim().slice(0, 20)) : [];
  const q = sel => card?.querySelector(sel);
  return { core: clone?.textContent.replace(/\s+/g, ' ').trim() ?? '', card: card?.textContent ?? '',
    frozen: q('[data-dg-frozen]')?.dataset.dgFrozen ?? null, sci: q('[data-dg-sci-frozen]')?.dataset.dgSciFrozen ?? null,
    eco: q('[data-dg-eco-frozen]')?.dataset.dgEcoFrozen ?? null, exp: q('[data-dg-exp-frozen]')?.dataset.dgExpFrozen ?? null,
    hasSci: !!q('section.dg-sci'), hasEco: !!q('section.dg-eco'), hasExp: !!q('section.dg-exp'),
    since: q('.dg-since')?.textContent ?? null, sinceN: q('.dg-since')?.dataset.dgSince ?? null, rivals: card?.querySelectorAll('.dg-rival, [data-dg-rivalwork], [data-dg-blocked]').length ?? 0, btns,
    result: res && !res.hidden && res.getClientRects().length ? res.dataset.result : null,
    // the chronicle's goal lines the card handed to the page (FS.demoCastles; screens/chronicle.mjs draws them)
    ends: (globalThis.__tg32.FS.demoCastles ?? []).filter(e => String(e.seq).startsWith('dg-end:')).map(e => ({ seq: e.seq, bell: e.bell, mine: e.mine, words: e.words })),
    longs: (globalThis.__tg32.FS.demoCastles ?? []).filter(e => String(e.seq).startsWith('dg-long:')).map(e => e.bell),
    saved: (() => { try { return JSON.parse(localStorage.getItem('vx-goal'))?.end?.bell ?? null; } catch { return null; } })(), signs: globalThis.__tg32signs ?? 0 };
});
const ACT = /^(dest-quick|sci|eco|exp-go|raid)$/;
const shot = async (p, name) => { if (opt.shots) await p.screenshot({ path: join(opt.shots, name) }).catch(() => {}); };
const END = { territory: (t, g) => t.chronEnd('\u0001', g.need, g.rules.holdBells), science: (t, g) => t.chronEndSci('\u0001', g.science.rules.need), economy: t => t.chronEndEco('\u0001'), exploration: (t, g) => t.chronEndExp('\u0001', g.exploration.rules.holdBells) };
/** The world `turns` after record `g`, with a castle taken, a tech learned and the marker taken AFTER the result (the scripted games make none). */
function changed(g, bell) {
  const x = structuredClone(g), turn = bell + 4;
  // (a caravan of the player's own nation that was on the road at the result arrives: its work grows — on the record,
  //  not on the card, whose great-work part is the result's)
  const si = x.economy.sites.findIndex(s => s.nation === g.player && s.share < 0.9);
  if (si >= 0) { x.economy.sites[si] = { ...x.economy.sites[si], share: x.economy.sites[si].share + 0.07 }; x.economy.delivered = x.economy.delivered.map((k, i) => k + Math.floor(x.economy.rules.cost[i] * 0.07)); }
  const ci = x.castles.findIndex(c => c.holder !== null && c.holder !== undefined);
  x.castles[ci] = { ...x.castles[ci], holder: (x.castles[ci].holder + 1) % 6, since: turn };
  const ti = x.science.techs.findIndex(k => !(k.knownBy ?? []).includes(2));
  if (ti >= 0) x.science.techs[ti] = { ...x.science.techs[ti], knownBy: [...(x.science.techs[ti].knownBy ?? []), 2] };
  // (the marker taken by another nation at `turn`: the holder at the end, if any, loses it after the turns it really held it)
  const e = x.exploration, was = e.holder !== null && e.holder !== undefined && e.since <= bell ? e.holder : null, by = was === 5 ? 4 : 5;
  x.exploration = { ...e, holder: by, since: turn, held: x.turn - turn, recent: [...(e.recent ?? []), ...(was === null ? [] : [{ bell: turn, kind: 'lost', nation: was, by, held: turn - e.since }]), { bell: turn, kind: 'planted', nation: by }].slice(-6) };
  return { rec: x, turn, n: 2 + (ti >= 0 ? 1 : 0) + (si >= 0 ? 1 : 0) };
}
async function view({ key, P, lang, w, h, touch }) {
  const G = GAMES[key], t = TEXT[lang], tag = `[${key} ${lang} ${w}x${h} view ${P}]`, bell = String(G.end.bell);
  const x = await open({ w, h, touch, lang });
  try {
    await x.p.evaluate(() => localStorage.clear());
    await show(x.p, viewOf(G.before, P));
    let c = await read(x.p);
    check(c.frozen === null && c.sci === null && c.eco === null && c.exp === null && c.result === null, `${tag} before the result: nothing frozen, no result screen`);
    check(c.ends.length === 0 && c.saved === null, `${tag} before the result: no end line in the chronicle, no end in the save`);
    const rivalsBefore = c.rivals;
    const first = viewOf(G.after[0], P), state = first.result.state;
    await show(x.p, first);
    c = await read(x.p);
    // #587: the economy completion banner holds the result screen (bell wait ≤ 3 s + 2.6 s moment) — poll up to 10 s.
    for (let i = 0; c.result !== state && i < 40; i++) { await new Promise(r => setTimeout(r, 250)); c = await read(x.p); }
    check(c.result === state, `${tag} the result screen: ${c.result}`);
    check(c.frozen === bell, `${tag} castles frozen at ${bell} (${c.frozen})`);
    check(c.hasSci && c.sci === bell, `${tag} science frozen at ${bell} (${c.sci})`);
    check(c.hasEco && c.eco === bell, `${tag} great work frozen at ${bell} (${c.eco})`);
    check(c.hasExp && c.exp === bell, `${tag} marker frozen at ${bell} (${c.exp})`);
    check(c.rivals === 0, `${tag} no rival line, rival bar or blocked-road line at the result (${c.rivals}; ${rivalsBefore} before it)`);
    check(!c.btns.some(b => ACT.test(b)), `${tag} no button that orders at the result (${c.btns.join(',')})`);
    check(c.since === null, `${tag} no "Since then" at the result`);
    check(c.saved === G.end.bell, `${tag} the save's goal section holds the end (${c.saved})`);
    const core0 = c.core;
    await shot(x.p, `${key}-${lang}-${w}x${h}-P${P}-1-result.png`);
    await x.p.click('#demo-result [data-dr="look"]');
    // ---- 60 turns of Keep looking (every second record, and the last)
    let bad = 0, looks = 0;
    for (let i = 2; i < G.after.length; i += (i + 2 < G.after.length ? 2 : 1)) {
      const g = viewOf(G.after[i], P);
      await show(x.p, g);
      c = await read(x.p);
      looks++;
      const errs = [];
      if (c.core !== core0) errs.push(`the card changed:\n   was ${core0.slice(0, 400)}\n   now ${c.core.slice(0, 400)}`);
      if (c.frozen !== bell || c.sci !== bell || c.eco !== bell || c.exp !== bell) errs.push(`frozen marks ${c.frozen}/${c.sci}/${c.eco}/${c.exp}`);
      if (c.rivals) errs.push(`rival lines ${c.rivals}`);
      if (c.btns.some(b => ACT.test(b))) errs.push(`buttons ${c.btns}`);
      if (c.result !== null) errs.push('the result screen came back');
      if (BAD.test(c.card)) errs.push('season / AI');
      if (errs.length) { bad++; if (bad <= 3) check(false, `${tag} +${g.turn - G.end.bell}: ${errs.join('; ')}`); }
    }
    check(bad === 0 && looks >= 25, `${tag} ${looks} looks over ${G.after.at(-1).turn - G.end.bell} turns after the result: the whole card as judged (${bad} bad)`);
    await shot(x.p, `${key}-${lang}-${w}x${h}-P${P}-2-after.png`);
    // ---- the world changes after the result: on "Since then" only
    const ch = changed(viewOf(G.after.at(-1), P), G.end.bell);
    await show(x.p, ch.rec);
    await show(x.p, { ...ch.rec, turn: ch.rec.turn + 1 });
    c = await read(x.p);
    check(c.core === core0, `${tag} a castle, a tech and the marker changed hands after the result: the card but "Since then" as judged${c.core === core0 ? '' : `\n   was ${core0.slice(0, 500)}\n   now ${c.core.slice(0, 500)}`}`);
    check(Number(c.sinceN) === ch.n && !!c.since && c.since.includes(String(ch.turn)) && c.since.includes(t.sinceExpPlanted('\u0001', ch.turn).split('\u0001')[1]), `${tag} "Since then" tells the ${ch.n} of them (${c.sinceN}: ${c.since})`);
    const since0 = c.since;
    // ---- the chronicle: one end line, naming the path that won; no held-long line after the result's turn
    check(c.ends.length === 1 && c.ends[0].seq === `dg-end:${G.end.bell}` && c.ends[0].bell === G.end.bell && c.ends[0].mine === (state === 'won'), `${tag} the chronicle got one end line at turn ${G.end.bell} (${JSON.stringify(c.ends.map(e => [e.seq, e.mine]))})`);
    // (verify-pr496, bug-hunt-goalhud-2: a result on two paths says "The game is over." once, at the end of the line)
    check(G.end.paths.every(p => (c.ends[0]?.words?.[lang] ?? '').includes(END[p.path](t, first).split('\u0001')[1].replace(t.chronOver, ''))), `${tag} it names ${G.end.paths.map(p => p.path).join(' + ')}: ${c.ends[0]?.words?.[lang]}`);
    check((c.ends[0]?.words?.[lang] ?? '').split(t.chronOver).length === 2 && (c.ends[0]?.words?.[lang] ?? '').endsWith(t.chronOver), `${tag} the end line says the game is over once, at its end: ${c.ends[0]?.words?.[lang]}`);
    check(c.longs.every(b => b <= G.end.bell), `${tag} no held-long line after the result's turn (${c.longs})`);
    // ---- the page loaded again over the changed world: the same card from the save
    await x.p.reload({ waitUntil: 'load' });
    await x.p.waitForFunction(() => globalThis.__tg32?.ready === true, null, { timeout: 15_000 });
    await show(x.p, { ...ch.rec, turn: ch.rec.turn + 1 });
    c = await read(x.p);
    check(c.result === state, `${tag} reload: the result screen is back (${c.result})`);
    await x.p.click('#demo-result [data-dr="look"]').catch(() => {});
    await show(x.p, { ...ch.rec, turn: ch.rec.turn + 2 });
    c = await read(x.p);
    check(c.core === core0, `${tag} reload: the card as judged${c.core === core0 ? '' : `\n   was ${core0.slice(0, 500)}\n   now ${c.core.slice(0, 500)}`}`);
    check(c.frozen === bell && c.sci === bell && c.eco === bell && c.exp === bell, `${tag} reload: frozen marks ${c.frozen}/${c.sci}/${c.eco}/${c.exp}`);
    check(c.since === since0, `${tag} reload: the same "Since then" (${c.since})`);
    check(c.ends.length === 1, `${tag} reload: one end line in the chronicle again (${c.ends.length})`);
    check(c.rivals === 0 && !c.btns.some(b => ACT.test(b)), `${tag} reload: no rival line, no button that orders`);
    await shot(x.p, `${key}-${lang}-${w}x${h}-P${P}-3-reload.png`);
    // ---- Play again: a new world, nothing of the old game stands
    await x.p.evaluate(() => globalThis.__tg32.newWorld());
    await show(x.p, viewOf(G.before, P));
    c = await read(x.p);
    check(c.frozen === null && c.sci === null && c.eco === null && c.exp === null && c.since === null, `${tag} a new world: nothing frozen, no "Since then"`);
    check(c.rivals === rivalsBefore, `${tag} a new world: the rival lines are back (${c.rivals})`);
    check(c.signs === 0, `${tag} nothing signed (${c.signs})`);
    say(`${tag} ${state} by ${G.end.paths.map(p => p.path)} · ${since0}`);
  } finally {
    check(x.errors.length === 0, `${tag} no page error ${x.errors.slice(0, 2).join(' | ')}`);
    await x.ctx.close();
  }
}
try {
  const D1 = { w: 1280, h: 800, touch: false }, PH = { w: 390, h: 844, touch: true }, PS = { w: 375, h: 667, touch: true }, DW = { w: 1440, h: 900, touch: false }, LS = { w: 667, h: 375, touch: true };
  const runs = [
    { key: 'castles', P: 3, lang: 'en', ...DW },      // won by the castles
    { key: 'science', P: 0, lang: 'ja', ...PH },      // lost to science (two winners)
    { key: 'economy', P: 2, lang: 'ja', ...PS },      // won by the great work (a tie with the castles)
    { key: 'economy', P: 5, lang: 'en', ...D1 },      // lost that tie
    { key: 'marker', P: 1, lang: 'en', ...LS },       // lost the marker it had held
    { key: 'markerOwn', P: 1, lang: 'ja', ...D1 },    // won by the marker
  ];
  let rivals = 0;
  for (const r of runs) await view(r);
} finally {
  await browser.close();
}
check(off.length === 0, `no request left the site or the allowed sources (${off.length}) ${off.slice(0, 3).join(' ')}`);
check(nonGet.length === 0, `no request but GET (${nonGet.length})`);
console.log(fails.length ? `\n${fails.length} test-gaps-32 card check(s) FAILED (${oks} ok)` : `\nall test-gaps-32 card checks passed (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
