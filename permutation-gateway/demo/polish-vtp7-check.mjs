#!/usr/bin/env node
// polish-vtp7 (owner Q-VTP7-1 (b), r0ze 2026-12-07 23:33; verify-typography-pass7): the goal card's header is one flex
// row — flag, title, the pill (a button once judged: "You won — Play again"), Fold / Show. The buttons never break or
// shrink (Q-VTP2-2 (a)), so with the 14 px card type the judged header left the title 80 px on a PC (3 rows, header
// 99 px) and, with Linux fonts (DejaVu Sans), 45 px: one word per row, 141 px. Now the title takes its own row above
// the buttons when they leave it less than TITLE_MIN (120 px) and less than it needs on one line (goalhud.mjs
// titleRowWanted / `dg-title-row`): the header is two rows. No type change.
// In the BROWSER, over the built page, through the goal card's own poll (startGoalHud) and one real keyless game
// (goal-playtest.mjs), EN/JA × 390x844, 667x375 (touch), 1280x800, 1440x900 (the rail standing and not) × before the
// result / judged × open / folded × the page's fonts and a wider face (letter-spacing on the card: the Linux case):
//   the class is on exactly when the rule says so, measured here from the boxes (not by the module's function);
//   on: the title is above the buttons, as wide as the header lets it, at most 2 rows; the header is no taller than
//   with the class off (measured by taking it off for a moment); the buttons stay whole inside the card;
//   always: nothing of the header leaves the card, no sideways scroll, the type is the card's (14 px; 12 sideways);
//   the class holds still over 12 frames (no flip); the judged PC / upright phone header is 2 rows in both faces.
// Before the result the pill is text that wraps beside the title (not a button): the rule leaves that row as it is; the
// check counts those states and says so (open question Q-PVTP7-1).
//
//   node polish-vtp7-check.mjs --dir dist-pages [--origin https://r0ze998.github.io --prefix /wylls/] [--shots DIR] [--print]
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
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, shots: { type: 'string' }, wide: { type: 'string', default: '0,0.08' }, print: { type: 'boolean', default: false }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
} });
const fails = [];
let oks = 0;
const check = (ok, what) => { if (ok) oks++; else { console.log(`FAIL ${what}`); fails.push(what); } };
const say = what => console.log(`     ${what}`);
const D = resolve(opt.dir) + sep, REPO = fileURLToPath(new URL('../../', import.meta.url));
const SRC_OK = ['permutation-gateway/demo/src/', 'permutation-server/web/', 'permutation-gateway/screens/demoeconomy.mjs', 'permutation-gateway/screens/demogoal.mjs', 'permutation-gateway/screens/rules.mjs', 'permutation-gateway/screens/demowin.mjs', 'permutation-gateway/screens/demopot.mjs'];   // (as test-gaps-32-card.mjs)   // (Pot PR 1: goalhud.mjs's pothud.mjs reads USDC_UNIT from demopot.mjs — pure, no imports)
const o = new URL(opt.origin).origin, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const FIXTURE = `${pre}frontier/polish-vtp7-check.html`, BOOT = `${pre}__pv7/boot.mjs`, SRC = `${pre}__src/`;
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


const WIDE = String(opt.wide).split(',').map(Number).filter(n => n >= 0);
const drawer = (p, open) => p.evaluate(open => { const pn = document.getElementById('panel'); if (pn) { if (open) pn.dataset.drawer = 'open'; else delete pn.dataset.drawer; } }, open);
const shot = async (p, name) => { if (opt.shots) await p.screenshot({ path: join(opt.shots, name) }).catch(() => {}); };
const rail = (p, rows) => p.evaluate(rows => {
  const r = document.getElementById('rail');
  if (!r) return;
  if (!rows) { r.innerHTML = ''; return; }
  const li = Array.from({ length: rows }, (_, i) => `<li class="waitp-t waitp-x" data-wait-timer="x${i}">Timer ${i + 1}: in ${i + 2} turns</li>`).join('');
  r.innerHTML = `<section class="waitp" aria-labelledby="waitp-h" data-wait-panel="open"><h2 class="waitp-h" id="waitp-h"><button type="button" class="waitp-tab" data-act="wait-toggle" aria-expanded="true" aria-controls="waitp-body"><span>While you wait</span></button></h2><div class="waitp-body" id="waitp-body"><ul class="waitp-timers">${li}</ul></div></section><div class="plate" style="min-height:160px">Village</div>`;
}, rows);
const frames = (p, n = 3) => p.evaluate(n => new Promise(r => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); }), n);
/** The header as the boxes say, measured without the module: the room the other parts leave the title, what it needs. */
const read = p => p.evaluate(async () => {
  const card = document.getElementById('demo-goal'), h = card?.querySelector(':scope > header');
  if (!card || !h || !h.getClientRects().length) return { away: true, cls: card ? [...card.classList].join(' ') : '' };
  const cs = getComputedStyle(h), title = h.querySelector(':scope > span:not(.dg-pill)'), ts = title ? getComputedStyle(title) : null;
  const kids = [...h.children].filter(e => getComputedStyle(e).display !== 'none');
  const others = kids.filter(e => e !== title), fixed = others.filter(e => e.tagName === 'BUTTON' || e.tagName === 'svg' || e.tagName === 'SVG');
  const gap = parseFloat(cs.columnGap) || 0, inner = h.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const w = e => e.getBoundingClientRect().width;
  // what one line of the title needs (a copy laid out on one line, off the flow)
  let need = 0;
  if (title) { const c = title.cloneNode(true); c.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;flex:none;width:auto;min-width:0;max-width:none'; h.appendChild(c); need = w(c); c.remove(); }
  // (fix-goaltitle, owner Q-LP87-1 (a)) the pill's text before the result counts at its one-line width (a copy on one line)
  const pill = others.find(e => e.tagName === 'SPAN' && e.classList.contains('dg-pill') && e.textContent);
  let pillNeed = 0;
  if (pill) { const c = pill.cloneNode(true); c.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;flex:none;width:auto;min-width:0;max-width:none;margin:0'; h.appendChild(c); pillNeed = w(c); c.remove(); }
  // (the flag at its drawn 16 px: beside a wrapped title the row squeezes it)
  const room = inner - fixed.reduce((s, e) => s + (/^svg$/i.test(e.tagName) ? Math.max(w(e), parseFloat(e.getAttribute('width')) || 0) : w(e)), 0) - gap * fixed.length - (pill ? pillNeed + gap : 0);
  const flagW = (() => { const f = h.querySelector(':scope > svg'); return f ? Math.round(w(f) * 10) / 10 : null; })();
  const on = card.classList.contains('dg-title-row');
  const tr = title?.getBoundingClientRect(), lh = ts ? parseFloat(ts.lineHeight) || parseFloat(ts.fontSize) * 1.4 : 0;
  const cr = card.getBoundingClientRect(), hr = h.getBoundingClientRect();
  const btns = [...h.querySelectorAll('button')].map(b => b.getBoundingClientRect());
  // the header's height with the class the other way (for a moment, in this task: no frame is painted between)
  let offH = null;
  if (on) { card.classList.remove('dg-title-row'); offH = h.getBoundingClientRect().height; card.classList.add('dg-title-row'); }
  // the class over 12 frames
  const seen = new Set();
  for (let i = 0; i < 12; i++) { await new Promise(r => requestAnimationFrame(() => r())); seen.add(card.classList.contains('dg-title-row')); }
  return {
    cls: [...card.classList].filter(c => /^(dg-|folded|composing)/.test(c)).sort().join(' '), on, flips: seen.size > 1,
    cardW: Math.round(cr.width * 10) / 10, inner: Math.round(inner * 10) / 10, room: Math.round(room * 10) / 10, need: Math.round(need * 10) / 10,
    titleShown: !!title && ts.display !== 'none' && tr.width > 0, wraps: !!ts && ts.whiteSpace !== 'nowrap', titleW: tr ? Math.round(tr.width * 10) / 10 : 0,
    rows: tr && lh ? Math.round(tr.height / lh) : 0, headH: Math.round(hr.height * 10) / 10, offH: offH === null ? null : Math.round(offH * 10) / 10,
    titleAbove: !!tr && btns.every(b => b.top >= tr.bottom - 0.5), titleText: title?.textContent ?? '',
    btnIn: btns.every(b => b.left >= cr.left - 0.5 && b.right <= cr.right + 0.5 && b.width > 0), btnRows: btns.map(b => Math.round(b.height)),
    btnOneLine: [...h.querySelectorAll('button')].every(b => b.getClientRects().length === 1 && b.getBoundingClientRect().height < 40),
    hOver: h.scrollWidth > h.clientWidth + 1, pageOver: document.documentElement.scrollWidth > innerWidth + 1,
    font: parseFloat(cs.fontSize), sideways: document.body.classList.contains('dpl-sideways-ok'), auto: card.classList.contains('folded') && document.body.classList.contains('dpl-sideways-ok'),
    wrapFlex: cs.flexWrap, pillNeed: Math.round(pillNeed * 10) / 10, flagW,
  };
});
const TITLE_MIN = 120;
const lineOf = m => Math.round(m.font * 1.45);   // (one line of the header's type)
const seenOn = [], squeezed = [];
function judge(m, tag, { desktopJudged } = {}) {
  if (m.away) { say(`${tag}: the card is away (${m.cls})`); return; }
  if (opt.print) say(`${tag}: ${m.on ? 'ROW' : 'one'} card ${m.cardW} room ${m.room} need ${m.need} pill ${m.pillNeed} flag ${m.flagW} title ${m.titleW}×${m.rows} rows, header ${m.headH}${m.offH !== null ? ` (off: ${m.offH})` : ''} [${m.cls}] ${m.sideways ? 'sideways' : ''}`);
  // the rule, from the boxes: a shown, wrapping title in the standing card (not the sideways strip, whose title is one clipped line)
  const want = m.titleShown && m.wraps && !m.sideways && m.room < Math.min(TITLE_MIN, m.need) - 0.5;
  const edge = Math.abs(m.room - Math.min(TITLE_MIN, m.need)) <= 1;   // (a sub-pixel tie may go either way)
  check(edge || m.on === want, `${tag}: the title's own row is ${want ? 'on' : 'off'} as the rule says (on ${m.on}; room ${m.room}, needs ${m.need}, min ${TITLE_MIN}; shown ${m.titleShown}, wraps ${m.wraps}, sideways ${m.sideways})`);
  check(!m.flips, `${tag}: the class holds still over 12 frames`);
  check(!m.hOver && !m.pageOver, `${tag}: nothing scrolls sideways (header ${m.hOver}, page ${m.pageOver})`);
  check(m.btnIn && m.btnOneLine, `${tag}: the header's buttons are whole, one line, inside the card (${m.btnIn}, ${m.btnOneLine}; ${m.btnRows})`);
  check(m.font >= 12, `${tag}: the header's type is unchanged (${m.font}px)`);
  if (m.on) {
    seenOn.push(tag);
    check(m.titleAbove, `${tag}: the title is on its own row above the buttons`);
    check(m.titleW >= m.inner - 16 - 6 - 1.5, `${tag}: … as wide as the header lets it (${m.titleW} of ${m.inner})`);
    check(m.rows >= 1 && m.rows <= 2, `${tag}: … on at most 2 rows (${m.rows})`);
    // (the buttons' case of #588: two rows no taller than the squeezed one. With the pill's text (fix-goaltitle) the pill
    //  wraps on row two beside Fold, so the header may grow by a line: the owner chose the title's row over the height)
    check(m.offH !== null && m.headH <= m.offH + (m.pillNeed ? lineOf(m) + 0.5 : 0.5), `${tag}: the header is no taller than on one row${m.pillNeed ? ' (+ one line: the pill wraps on row two)' : ''} (${m.headH} against ${m.offH})`);
  } else if (m.titleShown && m.wraps && !m.sideways && m.rows > 2) squeezed.push(`${tag}: ${m.titleW}px, ${m.rows} rows, header ${m.headH}px`);
  // (fix-goaltitle, LP87-8) the header flag keeps its drawn 16 px
  if (m.flagW !== null) check(m.flagW >= 15.5, `${tag}: the header flag is not squeezed (${m.flagW}px)`);
  // (the 310 px card's case; the 320x568 phone's card is 240 px: "You won — Play again" and Fold take a row each there)
  if (desktopJudged && m.cardW >= 300) {
    check(m.on, `${tag}: the judged header gives the title its own row`);
    check(m.rows === 1 && m.headH <= 72, `${tag}: … two rows in all: the title on one line, header ${m.headH}px (was 99 / 141 with Linux fonts)`);
  }
}
async function view({ lang, w, h, touch, rows, wide }) {
  const tag0 = `[${lang} ${w}x${h}${rows ? ` rail ${rows}` : ''}${wide ? ` wide ${wide}em` : ''}]`;
  const x = await open({ w, h, touch, lang });
  try {
    await x.p.evaluate(() => localStorage.clear());
    // (a phone held sideways plays only after "Play sideways" on the upright card: phonelayout.mjs dpl-sideways-ok)
    if (touch && w > h) await x.p.evaluate(() => document.body.classList.add('dpl-sideways-ok'));
    if (wide) await x.p.addStyleTag({ content: `#demo-goal{letter-spacing:${wide}em}` });
    if (!touch) await rail(x.p, rows);
    await show(x.p, viewOf(G.before, P)); await show(x.p, viewOf(G.before, P)); await frames(x.p);
    judge(await read(x.p), `${tag0} before the result`);
    await shot(x.p, `${lang}-${w}x${h}${rows ? `-rail${rows}` : ''}${wide ? '-wide' : ''}-before.png`);
    const fold = async () => { const b = await x.p.$('#demo-goal > header [data-dg="fold"]'); if (b && await b.isVisible()) { await b.click(); await frames(x.p, 4); return true; } return false; };
    if (await fold()) { judge(await read(x.p), `${tag0} before the result, Fold/Show pressed`); await fold(); }
    await show(x.p, viewOf(G.after[0], P));
    await x.p.click('#demo-result [data-dr="look"]');
    await show(x.p, viewOf(G.after[2], P)); await frames(x.p);
    const desktopJudged = !(touch && w > h);   // (the PC card and the upright phone's: the same 310 px card)
    let m = await read(x.p);
    judge(m, `${tag0} judged`, { desktopJudged: desktopJudged && !/dg-short/.test(m.cls ?? '') });
    await shot(x.p, `${lang}-${w}x${h}${rows ? `-rail${rows}` : ''}${wide ? '-wide' : ''}-judged.png`);
    if (await fold()) { m = await read(x.p); judge(m, `${tag0} judged, Fold/Show pressed`); await shot(x.p, `${lang}-${w}x${h}${rows ? `-rail${rows}` : ''}${wide ? '-wide' : ''}-judged-fold.png`); await fold(); }
    // the keyboard: "Play again" takes the focus and stays whole in the card's view
    const again = await x.p.$('#demo-goal > header .dg-again');
    if (again && await again.isVisible()) {
      await again.focus(); await frames(x.p, 3);
      const vis = await x.p.evaluate(() => { const c = document.getElementById('demo-goal').getBoundingClientRect(), b = document.querySelector('#demo-goal > header .dg-again').getBoundingClientRect(); return b.top >= c.top - 1 && b.bottom <= c.bottom + 1 && b.left >= c.left - 1 && b.right <= c.right + 1; });
      check(vis, `${tag0} judged: "Play again" focused is whole inside the card`);
      judge(await read(x.p), `${tag0} judged, "Play again" focused`);
    }
    if (touch) { await drawer(x.p, true); await frames(x.p, 4); judge(await read(x.p), `${tag0} judged, the drawer open`); await drawer(x.p, false); await frames(x.p, 4); }
    await x.p.evaluate(() => globalThis.__tg32.newWorld());
    await show(x.p, viewOf(G.before, P)); await frames(x.p);
    judge(await read(x.p), `${tag0} a new world`);
    say(`${tag0} ok`);
  } finally {
    check(x.errors.length === 0, `${tag0} no page error ${x.errors.slice(0, 2).join(' | ')}`);
    await x.ctx.close();
  }
}
try {
  const VIEWS = [{ w: 320, h: 568, touch: true }, { w: 390, h: 844, touch: true }, { w: 667, h: 375, touch: true }, { w: 1280, h: 800, touch: false }, { w: 1440, h: 900, touch: false }];
  for (const lang of ['en', 'ja']) for (const v of VIEWS) for (const wide of WIDE) for (const rows of v.touch ? [0] : [0, 16]) await view({ ...v, lang, rows, wide });
} finally {
  await browser.close();
}
// (fix-goaltitle, owner Q-LP87-1 (a): before the result too — no title of more than two rows beside the pill any more)
check(squeezed.length === 0, `no title squeezed to more than 2 rows beside the pill or the buttons (${squeezed.length} states)${squeezed.length ? `\n       ${squeezed.join('\n       ')}` : ''}`);
check(seenOn.length > 0, `the title's own row was seen (${seenOn.length} states)`);
check(off.length === 0, `no request left the site or the allowed sources (${off.length}) ${off.slice(0, 3).join(' ')}`);
check(nonGet.length === 0, `no request but GET (${nonGet.length})`);
console.log(fails.length ? `\n${fails.length} polish-vtp7 check(s) FAILED (${oks} ok)` : `\nall polish-vtp7 checks passed (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
