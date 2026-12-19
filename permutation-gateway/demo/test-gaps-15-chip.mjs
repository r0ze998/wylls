#!/usr/bin/env node
// test-gaps-15 (#336 loop-play-phone, verify-pr336): the Village drawer's long fact chip ("Shielded for 3:59:59 (about
// 4 minutes in real time)") wraps inside the drawer instead of pushing its "?" off a phone's screen. Before #336 the chip
// row ran −39…360 px on a 360-px phone (EN) and the whole drawer was scrolled sideways, on desktop EN too.
//
//   node test-gaps-15-chip.mjs --dir dist-pages [--view 320x568,360x640,…] [--lang en,ja]
//
// The real drawer needs a joined village (signing), so this never runs the page: it takes the BUILT game page's HTML
// (dist/frontier/index.html) with every <script> removed, opens its #panel as the app does for a village (data-drawer
// open, data-kind holding, the phone sheet full), and puts in #panel-body the village card's head as holding.mjs builds
// it — rendered here in Node by the page's own chip(), termButton(), cardHead(), stamp(), L and countdown(), in EN and JA.
// Headless Chromium opens it at the real Pages host name with the bundle's CSS, art and fonts (Playwright routes; any
// other request refused and counted). No script of the page runs: nothing is signed, no key exists, no socket.
// Per screen size × language: the chip row and its "?" lie inside the window and inside #panel-body, #panel-body does not
// scroll sideways, the "?" is at least 24×24 and answers a tap at its centre (elementFromPoint).
import { chromium } from 'playwright-core';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  view: { type: 'string', default: '320x568,360x640,375x667,390x844,412x915,768x1024,1280x800,1440x900' }, lang: { type: 'string', default: 'en,ja' },
} });
const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const D = resolve(opt.dir) + sep, WEB = new URL('../../permutation-server/web/', import.meta.url);

// the head of the village card, as screens/holding.mjs writes it (pinned below, so a change there fails here first)
const HOLDING = await readFile(new URL('frontier/screens/holding.mjs', WEB), 'utf8');
// (live-playtest-1215, Q-LPT-7 (a): the War says the shield in turns — clock.mjs turn terms; every other world as below;
//  vln-followups Q-VLN-4 (a): a War shield longer than the war has left says words — clock.mjs pastWar;
//  war-shield-label Q-LPT-9 (a): those words are "Shielded until the war ends" — clock.mjs shieldPastWar)
const SHIELD_LI = "${f.shieldLeft > 0 ? html`<li>${chip(turnTermsOn() ? (shieldPastWar(f.shieldLeft) ? L`戦争の終わりまで守られています` : L`保護 あと ${fmtNum(turnsFor(f.shieldLeft))} ターン`) : `${L`保護 あと ${countdown(f.shieldLeft)}`}${realTail(f.shieldLeft)}`, 'info', 'shield')}${termButton('shield')}</li>` : ''}";
const DORMANT_LI = "${f.dormantIn <= 0 ? html`<li>${chip(L`休眠中`, 'bad', 'moon')}${termButton('dormant')}</li>` : ''}";
check(HOLDING.includes(SHIELD_LI) && HOLDING.includes(DORMANT_LI) && HOLDING.includes('html`<ul class="fact-chips">'), 'screens/holding.mjs still builds the shield / dormant chips as this check does');
const { chip, cardHead, stamp } = await import(new URL('frontier/screens/parts.mjs', WEB));
const { termButton } = await import(new URL('frontier/hud/glossary.mjs', WEB));
const { L, inEachLang } = await import(new URL('lang.mjs', WEB));
const { countdown } = await import(new URL('frontier/clock.mjs', WEB));
const { spanWords } = await import(new URL('frontier/seasonterms.mjs', WEB));
// a long shield (3:59:59) on a ×60 world: realTail's own words, (about 4 minutes in real time)
const LEFT = 3 * 3600 + 59 * 60 + 59;
const head = inEachLang(() => String(html(cardHead, stamp, chip, termButton, L, countdown, spanWords)));
function html(cardHead, stamp, chip, termButton, L, countdown, spanWords) {
  const h = cardHead({ id: 'holding-title', ic: 'home', title: L`村`, sub: 'Hamlet · Borealis', side: stamp(L`仮`, 'warn') });
  return `<section class="vcard village-head" aria-labelledby="holding-title">${h}<ul class="fact-chips">
    <li>${chip(`${L`保護 あと ${countdown(LEFT)}`}${L`（実時間で約 ${spanWords(LEFT / 60)}）`}`, 'info', 'shield')}${termButton('shield')}</li>
    <li>${chip(L`休眠中`, 'bad', 'moon')}${termButton('dormant')}</li></ul></section>`;
}
check(/Shielded for 3:59:59 \(about 4 minutes in real time\)/.test(head.en) && /保護 あと 3:59:59（実時間で約 4 分）/.test(head.ja), `the chip text is the page's own EN / JA (${head.en.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 70)}…)`);
const shell = (await readFile(join(D, 'frontier', 'index.html'), 'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  // (fix-loop43: the load cover goes with the scripts — the page bundle takes it away, src/loadcover.mjs)
  .replace(/<style id="demo-cover-css">[\s\S]*?<\/style>/, '').replace(/<div id="demo-cover"[\s\S]*?<\/p><\/div>/, '');
check(shell.includes('<div id="panel-body"></div>') && !/<script/i.test(shell), 'the built game page has the drawer (#panel-body) and no script is left in the copy');
const page = lang => shell.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`)
  .replace(/<body([^>]*)>/, '<body$1 data-drawer="open" data-kind="holding" data-doc="">')
  .replace('<section class="panel" id="panel" aria-labelledby="panel-title" data-drawer="closed">', '<section class="panel" id="panel" aria-labelledby="panel-title" data-drawer="open" data-kind="holding" data-doc="" data-sheet="full">')
  .replace('<div id="panel-body"></div>', `<div id="panel-body">${head[lang]}</div>`);

const o = new URL(opt.origin).origin, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const FIXTURE = `${pre}frontier/test-gaps-15-chip.html`;
const off = [];
const browser = await chromium.launch(muted());
try {
  for (const lang of opt.lang.split(',')) for (const v of opt.view.split(',')) {
    const [w, h] = v.split('x').map(Number), phone = w < 760;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1, locale: lang === 'ja' ? 'ja-JP' : 'en-US' });
    await ctx.route('**/*', async r => {
      const u = new URL(r.request().url());
      if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) off.push(u.href); return r.abort('blockedbyclient'); }
      if (u.pathname === FIXTURE) return r.fulfill({ status: 200, contentType: 'text/html', body: page(lang) });
      const rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null, full = rel === null ? null : normalize(join(D, rel));
      if (full && full.startsWith(D) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
      return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
    });
    const p = await ctx.newPage();
    await p.goto(`${o}${FIXTURE}`, { waitUntil: 'load' });
    await p.evaluate(() => document.fonts?.ready);
    const m = await p.evaluate(() => {
      const r = e => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
      const body = document.getElementById('panel-body'), panel = document.getElementById('panel'), li = document.querySelector('.fact-chips li'), q = li?.querySelector('.term-q'), c = li?.querySelector('.chip');
      if (!q) return null;
      q.scrollIntoView({ block: 'center', inline: 'nearest' });
      const qb = q.getBoundingClientRect(), hit = document.elementFromPoint(qb.left + qb.width / 2, qb.top + qb.height / 2);
      const s = getComputedStyle(panel);
      return { vw: innerWidth, li: r(li), q: r(q), chip: r(c), body: r(body), panelShown: s.visibility !== 'hidden' && Number(s.opacity) > 0.5 && panel.getBoundingClientRect().width > 100,
        sideways: body.scrollWidth - body.clientWidth, scrolledX: body.scrollLeft + (document.scrollingElement?.scrollLeft ?? 0), tap: !!hit && q.contains(hit), hitName: hit ? `${hit.tagName.toLowerCase()}.${hit.className}` : null };
    });
    const tag = `[${lang} ${v}]`;
    if (!m) { check(false, `${tag} the chip row is on the page`); await ctx.close(); continue; }
    check(m.panelShown, `${tag} the drawer is open and visible (#panel ${m.body.w} px wide)`);
    check(m.li.l >= 0 && m.li.r <= m.vw && m.q.l >= 0 && m.q.r <= m.vw, `${tag} chip row ${m.li.l}…${m.li.r} and "?" ${m.q.l}…${m.q.r} inside the window 0…${m.vw}`);
    check(m.li.l >= m.body.l && m.li.r <= m.body.r && m.q.r <= m.body.r, `${tag} chip row inside the drawer body ${m.body.l}…${m.body.r}`);
    check(m.sideways <= 1 && m.scrolledX === 0, `${tag} the drawer does not scroll sideways (overflow ${m.sideways} px, scrolled ${m.scrolledX})`);
    check(m.q.w >= 24 && m.q.h >= 24 && m.tap, `${tag} "?" ${m.q.w}×${m.q.h} answers a tap at its centre (${m.hitName}); chip ${m.chip.w}×${m.chip.h}`);
    await ctx.close();
  }
} finally { await browser.close(); }
check(off.length === 0, `no request left the site (${off.length}${off.length ? `: ${[...new Set(off)].slice(0, 3).join(' ')}` : ''})`);
console.log(fails.length ? `\n${fails.length} check(s) failed` : '\nall checks passed');
process.exit(fails.length ? 1 : 0);
