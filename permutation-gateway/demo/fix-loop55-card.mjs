#!/usr/bin/env node
// fix-loop55 (reports/loop-play55.md nit-1, D-loop-play55-1): on a phone, a march drafted when the result comes — or
// Hosts → March opened after "Keep looking" — trimmed the frozen goal card to its castle rows: `#demo-goal.composing`
// hid the ended line ("The game is over…") and every "at the end (turn N)" row (.dg-ended, .dg-me), which PLAY-DEMO
// "After the result" says stand as the game was judged. Now the card carries `dg-judged` once the record has a result
// and the trim is `.composing:not(.dg-judged)`. In the BROWSER, over the built page, through the goal card's own poll
// (startGoalHud) as test-gaps-32-card.mjs: one real game of the demo's world (keyless, goal-playtest.mjs), per phone
// size (390x844, 667x375) × EN/JA × (a) a march drafted before the result and (b) drafted after Keep looking, the
// drawer shut and open:
//   before the result the draft still trims the card (ended line none, claim lines hidden — unchanged);
//   at the result / after Keep looking with the draft up: the ended line and every frozen "at the end" row are
//   SHOWN, the card's text (buttons aside) is the same as with no draft; the castle rows keep their "March here"
//   while a march is drafted (merged behaviour, test-gaps-32 / Q-TG32-1 still r0ze's); no other order button;
//   desktop 1280x800: never `composing` (unchanged).
// The draft is the order sheet's title element (#mc-title) — the one thing the goal card reads of it.
//
//   node fix-loop55-card.mjs --dir dist-pages [--origin https://r0ze998.github.io --prefix /wylls/] [--shots DIR]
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
const FIXTURE = `${pre}frontier/fix-loop55-card.html`, BOOT = `${pre}__fl55/boot.mjs`, SRC = `${pre}__src/`;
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

function judged(c, tag, t, phone, autoFold = false) {
  // (the drawer open and no draft: the card keeps to its header by design — demo-goal-polish-1 — so only that is read)
  if (autoFold) { check(phone && c.cls.includes('dg-auto-fold') && c.ended === 0 && c.frozen === 4, `${tag}: drawer open, no draft — the card folded to its header as before (${c.cls})`); return; }
  const state = G.after[0].result.nations.includes(P) ? 'won' : 'lost';
  // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: a won or lost card has no "The game is over: …" line any more)
  check(c.ended === 0, `${tag}: no ended line on a ${state} card (${c.ended}: ${c.endedText.slice(0, 70)})`);
  check(c.frozen === 4 && c.frozenShown === c.frozen, `${tag}: every "at the end (turn ${bell})" row is shown (${c.frozenShown}/${c.frozen}; ${c.cls}; body ${c.bodyShown})`);
  check(c.frozenText.length === 3 && c.frozenText.every(s => s.includes(bell)), `${tag}: … each naming turn ${bell} (${c.frozenText.filter(s => !s.includes(bell)).join(' | ').slice(0, 160)})`);
  check(c.meShown === c.me && c.ruleShown === c.rule, `${tag}: no claim or rule line hidden (${c.meShown}/${c.me}, ${c.ruleShown}/${c.rule})`);
  check(!phone || c.cls.includes('dg-judged'), `${tag}: the card is marked judged (${c.cls})`);
}

async function view({ lang, w, h, phone, when, open: drawerOpen }) {
  const t = TEXT[lang], tag = `[${lang} ${w}x${h} draft ${when}${drawerOpen ? ' drawer open' : ''}]`;
  const x = await open({ w, h, touch: phone, lang });
  try {
    await x.p.evaluate(() => localStorage.clear());
    if (drawerOpen) await drawer(x.p, true);
    await show(x.p, viewOf(G.before, P));
    // (a phone starts with the card folded to its header; the player opens it, as loop-play55 d had it)
    if (phone) await x.p.evaluate(() => { const c = document.getElementById('demo-goal'); if (c.classList.contains('folded')) c.querySelector('[data-dg="fold"]').click(); });
    // the card with no draft at the result, for the text it must keep with one
    await show(x.p, viewOf(G.before, P));
    if (when === 'before') {
      await draft(x.p, true);
      await show(x.p, viewOf(G.before, P));
      const c = await read(x.p);
      // before the result the draft trims the card on a phone, as before (only the castles and their "March here")
      if (phone) check(c.cls.includes('composing') && !c.cls.includes('dg-judged') && c.ended === 0 && c.meShown === 0, `${tag} before the result: the draft still trims the card (${c.cls}; claim lines shown ${c.meShown}/${c.me})`);
      else check(!c.cls.includes('composing') && c.meShown === c.me, `${tag} before the result: a desktop is never "composing" (${c.cls})`);
      check(c.castleGo === c.castles && c.castles > 0, `${tag} before the result: "March here" on every castle row (${c.castleGo}/${c.castles})`);
    }
    await show(x.p, viewOf(G.after[0], P));
    let c = await read(x.p);
    // #587: the economy completion banner holds the result screen (bell wait ≤ 3 s + 2.6 s moment) — poll up to 10 s.
    for (let i = 0; !c.result && i < 40; i++) { await new Promise(r => setTimeout(r, 250)); c = await read(x.p); }
    check(!!c.result, `${tag}: the result screen (${c.result})`);
    if (when === 'before') judged(c, `${tag} at the result, behind the result screen`, t, phone);
    await x.p.click('#demo-result [data-dr="look"]');
    await show(x.p, viewOf(G.after[2], P));
    if (when === 'after') {
      // Keep looking with no draft: the card as judged; then Hosts → March
      c = await read(x.p);
      judged(c, `${tag} Keep looking, no draft`, t, phone, drawerOpen);
      const core0 = c.core;
      await draft(x.p, true);
      await show(x.p, viewOf(G.after[3], P));
      c = await read(x.p);
      check(c.core === core0, `${tag} Keep looking, then a draft: the card's text (buttons aside) unchanged${c.core === core0 ? '' : `\n   was ${core0.slice(0, 300)}\n   now ${c.core.slice(0, 300)}`}`);
    }
    for (let i = 4; i < Math.min(G.after.length, 10); i += 2) {
      await show(x.p, viewOf(G.after[i], P));
      c = await read(x.p);
      judged(c, `${tag} +${G.after[i].turn - G.after[0].result.bell} with the draft up`, t, phone);
      if (phone) check(c.cls.includes('composing'), `${tag}: still "composing" for its layout (${c.cls})`);
      // (merged behaviour: the castle rows keep "March here" while a march is drafted after the result — test-gaps-32,
      //  Q-TG32-1 open with r0ze; every other order button gone, Q-LP38-1 (a) / fix-loop46)
      check(c.castleGo === c.castles && c.castles > 0, `${tag}: "March here" on each castle row while drafted (${c.castleGo}/${c.castles}; Q-TG32-1 as merged)`);
      check(c.otherGo === 0, `${tag}: no other order button (${c.otherGo})`);
    }
    await shot(x.p, `${lang}-${w}x${h}-${when}${drawerOpen ? '-drawer' : ''}.png`);
    // the draft put away: the card as judged, no "March here"
    await draft(x.p, false);
    await show(x.p, viewOf(G.after.at(-1), P));
    c = await read(x.p);
    judged(c, `${tag} draft put away`, t, phone, drawerOpen);
    check(!c.cls.includes('composing') && c.castleGo === 0, `${tag} draft put away: not composing, no "March here" (${c.cls}; ${c.castleGo})`);
    // Play again (a new world, no result): the mark goes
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
  const PH = { w: 390, h: 844, phone: true }, LS = { w: 667, h: 375, phone: true }, D1 = { w: 1280, h: 800, phone: false };
  for (const size of [PH, LS]) for (const lang of ['en', 'ja']) for (const when of ['before', 'after']) await view({ ...size, lang, when, open: false });
  await view({ ...PH, lang: 'en', when: 'before', open: true });
  await view({ ...LS, lang: 'ja', when: 'after', open: true });
  await view({ ...D1, lang: 'en', when: 'before', open: false });
} finally {
  await browser.close();
}
check(off.length === 0, `no request left the site or the allowed sources (${off.length}) ${off.slice(0, 3).join(' ')}`);
check(nonGet.length === 0, `no request but GET (${nonGet.length})`);
console.log(fails.length ? `\n${fails.length} fix-loop55 card check(s) FAILED (${oks} ok)` : `\nall fix-loop55 card checks passed (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
