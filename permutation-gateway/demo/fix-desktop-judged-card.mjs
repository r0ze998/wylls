#!/usr/bin/env node
// fix-desktop-judged (D-verify-pr463-1 / D-fix-loop55-1, the desktop variant of loop-play55 nit-1): on a desktop the
// goal card ends above the rail's top item ("While you wait", the to-do tab, the plate) and, with a march drafted and
// under 420px of room, takes `dg-tight` (goalhud.mjs fit), which hid .dg-me/.dg-ended/.dg-rule/.dg-rival/.dg-muted —
// with the result set too: no ended line ("The game is over…") and no "at the end (turn N)" row, against PLAY-DEMO
// "After the result" (the card stands as judged). Now the tight trim is `.dg-tight:not(.dg-judged)` (as #463 did for
// the phone's `composing`): once judged the card keeps those lines and scrolls inside its room instead.
// In the BROWSER, over the built page, through the goal card's own poll (startGoalHud), one real keyless game
// (goal-playtest.mjs), 1440x900 × EN/JA × (a) a march drafted before the result, (b) drafted after Keep looking, with
// the rail's "While you wait" panel standing (real waitp markup and frontier.css; two heights: room ≈ 300px and ≈ 140px)
// and with no rail item (room unbounded, never tight):
//   before the result the draft still trims the tight card (no claim line shown — unchanged);
//   from the result on, drafted: the ended line and every frozen "at the end" row SHOWN (computed style), the card's
//   text (buttons aside) the same as with no draft, the card within its room (ends above the rail's top item) and,
//   if its content is taller, scrolling inside so the ended line and the rows can be reached;
//   the draft put away: not tight, the card as judged; a new world: not judged.
// The phone sizes are fix-loop55-card.mjs's (unchanged).
//
//   node fix-desktop-judged-card.mjs --dir dist-pages [--origin https://r0ze998.github.io --prefix /wylls/] [--shots DIR]
//
// Only GET to the site; nothing signed; the browser starts muted.
import { chromium } from 'playwright-core';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { mkdirSync } from 'node:fs';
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
const SRC_OK = ['permutation-gateway/demo/src/', 'permutation-server/web/', 'permutation-gateway/screens/demoeconomy.mjs', 'permutation-gateway/screens/demogoal.mjs', 'permutation-gateway/screens/rules.mjs', 'permutation-gateway/screens/demowin.mjs', 'permutation-gateway/screens/demopot.mjs'];   // (as test-gaps-32-card.mjs)   // (Pot PR 1: goalhud.mjs's pothud.mjs reads USDC_UNIT from demopot.mjs — pure, no imports)
const o = new URL(opt.origin).origin, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const FIXTURE = `${pre}frontier/fix-desktop-judged-card.html`, BOOT = `${pre}__fdj/boot.mjs`, SRC = `${pre}__src/`;
if (opt.shots) mkdirSync(opt.shots, { recursive: true });

// ------------------------------------------------------------------ one real game (Node, keyless), past the result
const recs = [];
await game({ nation: 3, strategy: 'active', set: {}, science: true, economy: true, exploration: true, turns: 400, after: 12, onLook: live => recs.push(live.goal()) });
const G = { before: recs.filter(g => !g.result).at(-1), after: recs.filter(g => g.result) };
check(!!G.before && G.after.length >= 8, `a real game with a result (${G.after.length} records after it)`);
const P = 3, bell = String(G.after[0].result.bell);
/** The game seen from nation P (as test-gaps-32-card.mjs viewOf). */
const viewOf = (g, p) => ({ ...g, player: p, result: g.result ? { ...g.result, state: g.result.nations.includes(p) ? 'won' : 'lost' } : null });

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


/** The card as a phone shows it: which parts are displayed (computed style, not the HTML: the HTML always had them). */
const read = p => p.evaluate(() => {
  const card = document.getElementById('demo-goal');
  const shown = el => { for (let e = el; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).display === 'none') return false; return true; };
  const q = sel => [...(card?.querySelectorAll(sel) ?? [])];
  // the frozen rows: the castles' / techs' / great work's "at the end (turn N)" lines and the marker's "At the end, …" line
  const frozen = q('[data-dg-frozen], [data-dg-sci-frozen], [data-dg-eco-frozen], [data-dg-exp-frozen] [data-dg-exp-holder]');
  const named = q('[data-dg-frozen], [data-dg-sci-frozen], [data-dg-eco-frozen]');
  const clone = card ? card.cloneNode(true) : null;
  clone?.querySelectorAll('button, .dg-since').forEach(e => e.remove());
  return {
    cls: card ? [...card.classList].filter(c => /^(composing|dg-judged|dg-tight|dg-off|dg-march-fold|dg-auto-fold|folded|dg-short)$/.test(c)).sort().join(' ') : '',
    ended: q('.dg-ended').length, endedShown: q('.dg-ended').filter(shown).length, endedText: q('.dg-ended')[0]?.textContent ?? '',
    frozen: frozen.length, frozenShown: frozen.filter(shown).length, frozenText: named.map(e => e.textContent),
    me: q('.dg-me').length, meShown: q('.dg-me').filter(shown).length, rule: q('.dg-rule').length, ruleShown: q('.dg-rule').filter(shown).length,
    bodyShown: !!card?.querySelector('.dg-body') && shown(card.querySelector('.dg-body')),
    castleGo: q('li[data-castle] button[data-act="dest-quick"]').length, castles: q('li[data-castle]').length,
    otherGo: q('button[data-act="dest-quick"]').filter(b => !b.closest('li[data-castle]')).length + q('[data-dg-raid], [data-dg-clear], [data-dg-exp-go], [data-dg-exp-stop]').length,
    core: clone?.textContent.replace(/\s+/g, ' ').trim() ?? '', result: (() => { const r = document.getElementById('demo-result'); return r && !r.hidden && r.getClientRects().length ? r.dataset.result : null; })(),
  };
});
/** Hosts → March: the order sheet's title (the one thing the goal card reads of a draft); `false` puts it away. */
const draft = (p, on) => p.evaluate(on => {
  let el = document.getElementById('mc-title');
  if (on && !el) { el = document.createElement('h3'); el.id = 'mc-title'; el.textContent = 'March'; document.body.appendChild(el); }
  if (!on) el?.remove();
}, on);
const drawer = (p, open) => p.evaluate(open => { const pn = document.getElementById('panel'); if (pn) { if (open) pn.dataset.drawer = 'open'; else delete pn.dataset.drawer; } }, open);
const shot = async (p, name) => { if (opt.shots) await p.screenshot({ path: join(opt.shots, name) }).catch(() => {}); };

/** The rail's "While you wait" panel standing (its own markup classes, styled by frontier.css) over a plate; `rows` sets its height; 0 = no rail item. */
const rail = (p, rows) => p.evaluate(rows => {
  const r = document.getElementById('rail');
  if (!r) return null;
  if (!rows) { r.innerHTML = ''; return null; }
  const li = Array.from({ length: rows }, (_, i) => `<li class="waitp-t waitp-x" data-wait-timer="x${i}">Timer ${i + 1}: in ${i + 2} turns</li>`).join('');
  r.innerHTML = `<section class="waitp" aria-labelledby="waitp-h" data-wait-panel="open"><h2 class="waitp-h" id="waitp-h"><button type="button" class="waitp-tab" data-act="wait-toggle" aria-expanded="true" aria-controls="waitp-body"><span>While you wait</span></button></h2><div class="waitp-body" id="waitp-body"><ul class="waitp-timers">${li}</ul></div></section><div class="plate" style="min-height:160px">Village</div>`;
  return Math.round(Math.min(...[...r.querySelectorAll(':scope > *, .waitp-tab')].map(e => e.getBoundingClientRect().top)));
}, rows);
/** The card's box against the rail: its bottom, the rail's top item, and whether it scrolls inside. */
const box = p => p.evaluate(() => {
  const c = document.getElementById('demo-goal'), r = c.getBoundingClientRect();
  const tops = [...document.querySelectorAll('#rail > *, #rail .waitp-tab')].map(e => e.getBoundingClientRect()).filter(b => b.height > 0).map(b => b.top);
  const reach = sel => { const e = c.querySelector(sel); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const b = e.getBoundingClientRect(), cb = c.getBoundingClientRect(); return b.top >= cb.top - 1 && b.bottom <= cb.bottom + 1; };
  const out = { bottom: Math.round(r.bottom), top: Math.round(r.top), railTop: tops.length ? Math.round(Math.min(...tops)) : null, scrolls: c.scrollHeight > c.clientHeight + 1, overflow: getComputedStyle(c).overflowY, ended: reach('.dg-ended'), lastFrozen: (() => { const f = [...c.querySelectorAll('[data-dg-frozen], [data-dg-sci-frozen], [data-dg-eco-frozen]')].at(-1); return f ? (f.scrollIntoView({ block: 'nearest' }), (() => { const b = f.getBoundingClientRect(), cb = c.getBoundingClientRect(); return b.top >= cb.top - 1 && b.bottom <= cb.bottom + 1; })()) : null; })() };
  c.scrollTop = 0;
  return out;
});

function judged(c, tag, t) {
  const state = G.after[0].result.nations.includes(P) ? 'won' : 'lost';
  // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: a won or lost card has no "The game is over: …" line any more)
  check(c.ended === 0, `${tag}: no ended line on a ${state} card (${c.ended}: ${c.endedText.slice(0, 70)}; ${c.cls})`);
  check(c.frozen === 4 && c.frozenShown === c.frozen, `${tag}: every "at the end (turn ${bell})" row is shown (${c.frozenShown}/${c.frozen}; ${c.cls}; body ${c.bodyShown})`);
  check(c.frozenText.length === 3 && c.frozenText.every(s => s.includes(bell)), `${tag}: … each naming turn ${bell}`);
  check(c.meShown === c.me && c.ruleShown === c.rule, `${tag}: no claim or rule line hidden (${c.meShown}/${c.me}, ${c.ruleShown}/${c.rule})`);
  check(c.cls.includes('dg-judged'), `${tag}: the card is marked judged (${c.cls})`);
  check(!c.cls.includes('composing'), `${tag}: a desktop is never "composing" (${c.cls})`);
}
async function fits(p, tag, rows) {
  const b = await box(p);
  if (!rows) { check(b.railTop === null, `${tag}: no rail item`); return b; }
  check(b.bottom <= b.railTop, `${tag}: the card ends above the rail's top item (card ${b.top}–${b.bottom}, rail ${b.railTop})`);
  check(b.overflow === 'auto' && b.ended === null && b.lastFrozen === true, `${tag}: the last "at the end" row can be reached inside the card, no ended line (overflow ${b.overflow}, scrolls ${b.scrolls}, ended ${b.ended}, last row ${b.lastFrozen})`);
  return b;
}

async function view({ lang, w, h, when, rows }) {
  const t = TEXT[lang], tag = `[${lang} ${w}x${h} draft ${when} ${rows ? `rail ${rows} rows` : 'no rail'}]`;
  const x = await open({ w, h, touch: false, lang });
  try {
    await x.p.evaluate(() => localStorage.clear());
    const railTop = await rail(x.p, rows);
    if (rows) say(`${tag} the rail's top item at y=${railTop} (room ≈ ${railTop - 112 - 8}px)`);
    await show(x.p, viewOf(G.before, P));
    await show(x.p, viewOf(G.before, P));
    const tight = !!rows;
    if (when === 'before') {
      await draft(x.p, true);
      await show(x.p, viewOf(G.before, P));
      const c = await read(x.p);
      if (tight) check(c.cls.includes('dg-tight') && !c.cls.includes('dg-judged') && c.ended === 0 && c.meShown === 0, `${tag} before the result: the draft still trims the tight card (${c.cls}; claim lines shown ${c.meShown}/${c.me})`);
      else check(!c.cls.includes('dg-tight') && c.meShown === c.me, `${tag} before the result: no rail item, never tight (${c.cls})`);
      check(c.castleGo === c.castles && c.castles > 0, `${tag} before the result: "March here" on every castle row (${c.castleGo}/${c.castles})`);
    }
    await show(x.p, viewOf(G.after[0], P));
    let c = await read(x.p);
    // #587: the economy completion banner holds the result screen (bell wait ≤ 3 s + 2.6 s moment) — poll up to 10 s.
    for (let i = 0; !c.result && i < 40; i++) { await new Promise(r => setTimeout(r, 250)); c = await read(x.p); }
    check(!!c.result, `${tag}: the result screen (${c.result})`);
    if (when === 'before') {
      judged(c, `${tag} at the result, behind the result screen`, t);
      check(c.cls.includes('dg-tight') === tight, `${tag} at the result: tight as the room says (${c.cls})`);
    }
    await x.p.click('#demo-result [data-dr="look"]');
    await show(x.p, viewOf(G.after[2], P));
    if (when === 'after') {
      c = await read(x.p);
      judged(c, `${tag} Keep looking, no draft`, t);
      const core0 = c.core;
      await draft(x.p, true);
      await show(x.p, viewOf(G.after[3], P));
      c = await read(x.p);
      check(c.cls.includes('dg-tight') === tight, `${tag} Keep looking, then a draft: tight as the room says (${c.cls})`);
      check(c.core === core0, `${tag} Keep looking, then a draft: the card's text (buttons aside) unchanged${c.core === core0 ? '' : `\n   was ${core0.slice(0, 300)}\n   now ${c.core.slice(0, 300)}`}`);
    }
    for (let i = 4; i < Math.min(G.after.length, 10); i += 2) {
      await show(x.p, viewOf(G.after[i], P));
      c = await read(x.p);
      judged(c, `${tag} +${G.after[i].turn - G.after[0].result.bell} with the draft up`, t);
      check(c.cls.includes('dg-tight') === tight, `${tag}: tight as the room says (${c.cls})`);
      check(c.castleGo === c.castles && c.castles > 0, `${tag}: "March here" on each castle row while drafted (${c.castleGo}/${c.castles}; Q-TG32-1 as merged)`);
      check(c.otherGo === 0, `${tag}: no other order button (${c.otherGo})`);
      const b = await fits(x.p, tag, rows);
      if (i === 4) say(`${tag} card ${b.top}–${b.bottom}, rail ${b.railTop}, scrolls inside ${b.scrolls}`);
    }
    await shot(x.p, `${lang}-${w}x${h}-${when}-${rows ? `rail${rows}` : 'norail'}.png`);
    await draft(x.p, false);
    await show(x.p, viewOf(G.after.at(-1), P));
    c = await read(x.p);
    judged(c, `${tag} draft put away`, t);
    check(!c.cls.includes('dg-tight') && c.castleGo === 0, `${tag} draft put away: not tight, no "March here" (${c.cls}; ${c.castleGo})`);
    await x.p.evaluate(() => globalThis.__tg32.newWorld());
    await show(x.p, viewOf(G.before, P));
    c = await read(x.p);
    check(!c.cls.includes('dg-judged') && c.ended === 0, `${tag} a new world: not judged (${c.cls})`);
    say(`${tag} ok`);
  } finally {
    check(x.errors.length === 0, `${tag} no page error ${x.errors.slice(0, 2).join(' | ')}`);
    await x.ctx.close();
  }
}
try {
  const DK = { w: 1440, h: 900 };
  for (const lang of ['en', 'ja']) for (const when of ['before', 'after']) for (const rows of [6, 16]) await view({ ...DK, lang, when, rows });
  await view({ ...DK, lang: 'en', when: 'after', rows: 0 });
  await view({ ...DK, lang: 'ja', when: 'before', rows: 0 });
} finally {
  await browser.close();
}
check(off.length === 0, `no request left the site or the allowed sources (${off.length}) ${off.slice(0, 3).join(' ')}`);
check(nonGet.length === 0, `no request but GET (${nonGet.length})`);
console.log(fails.length ? `\n${fails.length} fix-desktop-judged card check(s) FAILED (${oks} ok)` : `\nall fix-desktop-judged card checks passed (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
