#!/usr/bin/env node
// test-gaps-16 (#345 demo-phone-layout, verify-pr345): the walletless demo on a phone, in a real browser, the parts that
// only verify-pr345's playtest caught (its B1 and B3 passed every CI check) and its upright-notice matrix.
//
//   node test-gaps-16-phone.mjs --dir dist-pages [--origin https://r0ze998.github.io --prefix /wylls/]
//
// The page is the BUILT game page (dist/frontier/index.html, its CSS and art) with every <script> removed — the page's
// app never runs: nothing is signed, no key exists, no wallet, no socket. Instead one module starts only the two demo
// overlays under test, from the repo's sources (routed read-only: demo/src, permutation-server/web): phonelayout.mjs
// (startPhoneLayout) and goalhud.mjs (startGoalHud, its real card and redraw loop), with a fixed goal record in place of
// the in-page world. Headless Chromium at the Pages host name; every other request refused and counted.
//
//   U  the "turn your phone upright" notice: shown, over the page, in the page's language, its button ≥ 44 px and pressed
//      by a real tap at 844x390, 932x430, 667x375 (touch); NOT at 1024x768 / 1180x820 (touch tablet), 390x844 / 375x667
//      (touch, upright), 844x390 / 1280x800 (mouse). "Continue sideways anyway" puts it away for the page load (a resize
//      does not bring it back), nothing is stored; turning an upright phone sideways shows it, turning back hides it.
//   N  Q-LPP-1 = c: on a phone the open goal card is capped so that one notice fits between it and the plate (the resting
//      sheet at the foot); a notice in the feed lies under the card and wholly above the plate, and a tap at its centre
//      hits it (verify-pr345 B1: the plate dropped from the clamp's foot left notices behind it).
//   M  Q-LPP-2 = b: the March card lists (behind one folded row, Q-LP36-1 a) every flag castle the player does not hold (the own nation's castle too while a
//      rival holds it — Q-LP33-1) with "March here" (≥ 44 px, tappable); a tap opens the order with THAT castle's tile as
//      its destination (verify-pr345 B3: the row no longer set the destination, 0/10 marches went to the castle). The own
//      castle stands first: "Your own flag castle: take it back", then, taken back, "…: reinforce it", and its tap leads there too.
import { chromium } from 'playwright-core';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import * as G from '../screens/demogoal.mjs';
import { TEXT } from './src/phonelayout.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  only: { type: 'string', default: 'U,N,M' },
} });
const fails = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const D = resolve(opt.dir) + sep, REPO = fileURLToPath(new URL('../../', import.meta.url));
// (the sources a fixture module may load: the two overlays and what they import — nothing else of the repo)
// (fix-loop40: goalhud.mjs reads the goal rule's pure progressOf from screens/demogoal.mjs — that one file, no import)
const SRC_OK = ['permutation-gateway/demo/src/', 'permutation-server/web/', 'permutation-gateway/screens/demoeconomy.mjs', 'permutation-gateway/screens/demogoal.mjs', 'permutation-gateway/screens/rules.mjs', 'permutation-gateway/screens/demowin.mjs', 'permutation-gateway/screens/demopot.mjs'];   // (fix-450: goalhud.mjs reads the science rate from rules.mjs and NATION_PATHS from demowin.mjs, #450)   // (item ㉑ economy: goalhud.mjs reads the great work's load rule from it — pure, imports fgeo.mjs only)   // (Pot PR 1: goalhud.mjs's pothud.mjs reads USDC_UNIT from demopot.mjs — pure, no imports)
const o = new URL(opt.origin).origin, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const FIXTURE = `${pre}frontier/test-gaps-16-phone.html`, BOOT = `${pre}__tg16/boot.mjs`, SRC = `${pre}__src/`;
const SEASON = /season|シーズン/i;

// a goal record as liveworld.mjs goalRecord makes it (as web-frontier-demo-design-batch.test.mjs): the player Aster (0);
// Cinder (2) holds Aster's own castle; Aster holds Borealis's (1); the others hold their own
const castles = [2, 0, 2, 3, 4, 5].map((holder, nation) => ({ nation, p: nation - 2, q: 1 + (nation % 2), tile: 7 + nation, holder, since: 95 }));
const progress = G.progressOf({ castles, bell: 100, postedBell: 40, rules: G.DEMO_GOAL });
const REC = { v: 1, kind: 'demo-goal', rules: { ...G.DEMO_GOAL }, need: 3, turn: 100, turnSecs: 12, posted: 40, player: 0, castles, progress, nextWave: 104, waveTroops: 200, late: false, leader: 2, result: null };
const NOT_HELD = castles.filter(c => c.holder !== REC.player).map(c => c.nation);   // [0, 2, 3, 4, 5]

const shell = (await readFile(join(D, 'frontier', 'index.html'), 'utf8')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  // (fix-loop43: the load cover goes with the scripts — the page bundle takes it away, src/loadcover.mjs)
  .replace(/<style id="demo-cover-css">[\s\S]*?<\/style>/, '').replace(/<div id="demo-cover"[\s\S]*?<\/p><\/div>/, '');
check(shell.includes('id="panel"') && shell.includes('id="feed"') && shell.includes('<div id="panel-body"></div>') && !/<script/i.test(shell), 'the built game page has #feed, #panel and its body, and no script is left in the copy');
// the resting plate: #panel with its drawer closed, the phone's peek sheet with a line in it (as the page's plate)
const PLATE = '<div class="plate-acts" style="padding:10px 12px"><p style="margin:0 0 8px">Hamlet · Aster</p><button type="button" class="btn">Build</button> <button type="button" class="btn">Train</button></div>';
const page = lang => shell.replace(/<html lang="[^"]*"/, `<html lang="${lang}"`)
  .replace(/<body([^>]*)>/, '<body$1 data-drawer="closed" data-doc="">')
  .replace('<section class="panel" id="panel" aria-labelledby="panel-title" data-drawer="closed">', '<section class="panel" id="panel" aria-labelledby="panel-title" data-drawer="closed" data-sheet="peek">')
  .replace('<div id="panel-body"></div>', `<div id="panel-body">${PLATE}</div>`)
  .replace('</body>', `<script type="module" src="${BOOT}"></script></body>`);
const boot = `
const REC = ${JSON.stringify(REC)};
globalThis.__tg16 = { dest: [], ready: false, rec: REC };
globalThis.__wyllsDemo = { world: async () => ({ goal: () => REC, records: () => [] }), section: { get: () => null, set: () => {} } };
document.addEventListener('click', e => { const b = e.target.closest?.('[data-act="dest-quick"]'); if (b && b.hidden) globalThis.__tg16.dest.push({ p: b.dataset.p, q: b.dataset.q, tile: b.dataset.tile }); }, true);
const { startPhoneLayout } = await import('${SRC}permutation-gateway/demo/src/phonelayout.mjs');
const { startGoalHud } = await import('${SRC}permutation-gateway/demo/src/goalhud.mjs');
startPhoneLayout(); startGoalHud(document, { read: async () => null });
globalThis.__tg16.ready = true;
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
    globalThis.__tg16signs = 0; globalThis.__tg16stored = 0;
    const S = globalThis.SubtleCrypto?.prototype;
    if (S?.sign) { const sign = S.sign; S.sign = function (...a) { globalThis.__tg16signs++; return sign.apply(this, a); }; }
    for (const k of ['localStorage', 'sessionStorage']) { try { const st = globalThis[k], set = st.setItem.bind(st); st.setItem = (a, b) => { globalThis.__tg16stored++; return set(a, b); }; } catch { /* none */ } }
  });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.goto(`${o}${FIXTURE}`, { waitUntil: 'load' });
  await p.waitForFunction(() => globalThis.__tg16?.ready === true, null, { timeout: 15_000 });
  await p.evaluate(() => document.fonts?.ready);
  await p.waitForTimeout(250);
  return { ctx, p, errors };
}
const frames = (p, n = 3) => p.evaluate(n => new Promise(r => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const tapAt = async (p, sel) => { const b = await p.locator(sel).first().boundingBox(); if (!b) return false; await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); return true; };
async function finish({ ctx, p, errors }, tag) {
  const s = await p.evaluate(() => [globalThis.__tg16signs, globalThis.__tg16stored]);
  check(s[0] === 0, `${tag} nothing signed (${s[0]})`);
  check(s[1] === 0, `${tag} nothing stored (${s[1]} writes)`);
  check(errors.length === 0, `${tag} no page error ${errors.slice(0, 2).join(' | ')}`);
  await ctx.close();
}

const upright = p => p.evaluate(() => {
  const e = document.getElementById('demo-upright');
  if (!e) return { there: false, shown: false };
  const s = getComputedStyle(e), r = e.getBoundingClientRect(), b = e.querySelector('[data-du="go"]')?.getBoundingClientRect();
  const top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  return { there: true, shown: s.display !== 'none' && s.visibility !== 'hidden' && r.width >= innerWidth - 1 && r.height >= innerHeight - 1, covers: !!top?.closest?.('#demo-upright'),
    title: e.querySelector('h2')?.textContent ?? '', text: e.textContent, lang: e.lang, btn: b ? [Math.round(b.width), Math.round(b.height)] : null };
});

try {
  // ------------------------------------------------------------------------------------------------ U
  if (opt.only.includes('U')) {
    const SIZES = [['844x390', true, true], ['932x430', true, true], ['667x375', true, true], ['1024x768', true, false], ['1180x820', true, false], ['390x844', true, false], ['375x667', true, false], ['844x390', false, false], ['1280x800', false, false]];
    for (const lang of ['en', 'ja']) for (const [v, touch, want] of SIZES) {
      const [w, h] = v.split('x').map(Number), tag = `[U ${lang} ${v} ${touch ? 'touch' : 'mouse'}]`, x = await open({ w, h, touch, lang });
      const u = await upright(x.p);
      check(u.there, `${tag} the notice is in the page`);
      if (!want) { check(!u.shown, `${tag} no "turn your phone upright" notice`); await finish(x, tag); continue; }
      check(u.shown && u.covers, `${tag} the notice covers the page`);
      check(u.lang === lang && u.title === TEXT[lang].upTitle, `${tag} in the page's language ("${u.title}")`);
      check(!SEASON.test(u.text), `${tag} no "season"`);
      check(!!u.btn && u.btn[1] >= 44, `${tag} "${TEXT[lang].upGo}" is ≥ 44 px high (${u.btn})`);
      check(await tapAt(x.p, '#demo-upright [data-du="go"]'), `${tag} tapped "${TEXT[lang].upGo}"`);
      await frames(x.p);
      check(!(await upright(x.p)).shown, `${tag} a tap on it puts the notice away`);
      await x.p.setViewportSize({ width: w - 20, height: h }); await frames(x.p);
      check(!(await upright(x.p)).shown, `${tag} it stays away (resized)`);
      await finish(x, tag);
    }
    // an upright phone turned sideways and back (one page load)
    for (const lang of ['en', 'ja']) {
      const tag = `[U ${lang} rotate]`, x = await open({ w: 390, h: 844, touch: true, lang });
      const a = await upright(x.p);
      await x.p.setViewportSize({ width: 844, height: 390 }); await frames(x.p);
      const b = await upright(x.p);
      await x.p.setViewportSize({ width: 390, height: 844 }); await frames(x.p);
      const c = await upright(x.p);
      check(!a.shown && b.shown && b.covers && !c.shown, `${tag} upright: none → sideways: shown → upright again: none (${a.shown}/${b.shown}/${c.shown})`);
      await finish(x, tag);
    }
  }

  // ------------------------------------------------------------------------------------------------ N
  if (opt.only.includes('N')) {
    const binding = [];
    for (const lang of ['en', 'ja']) for (const v of ['390x844', '375x667', '360x640', '412x915']) {
      const [w, h] = v.split('x').map(Number), tag = `[N ${lang} ${v}]`, x = await open({ w, h, touch: true, lang }), p = x.p;
      // the goal card starts folded on a phone: the player's Show opens it
      check(await tapAt(p, '#demo-goal [data-dg="fold"]'), `${tag} pressed the goal card's Show`);
      await p.waitForTimeout(300); await frames(p);
      const geo = () => p.evaluate(() => {
        const r = e => { const b = e.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right), h: Math.round(b.height) }; };
        const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
        const card = document.getElementById('demo-goal'), feed = document.getElementById('feed'), toast = feed.firstElementChild;
        // the plate: the top of what stands at the foot (the resting sheet, the tabs)
        const foot = Math.min(innerHeight, ...[...document.querySelectorAll('#panel, #tabs')].filter(e => shown(e) && e.getBoundingClientRect().top > 120 && e.getBoundingClientRect().height > 0).map(e => Math.round(e.getBoundingClientRect().top)));
        const tb = toast?.getBoundingClientRect(), hit = tb ? document.elementFromPoint(tb.left + tb.width / 2, tb.top + tb.height / 2) : null;
        return { open: !card.classList.contains('folded'), cap: card.classList.contains('dpl-cap'), capVar: card.style.getPropertyValue('--dpl-cap'), card: r(card), scrolls: card.scrollHeight > card.clientHeight + 1,
          foot, panel: r(document.getElementById('panel')), toast: toast ? r(toast) : null, hit: !!hit && !!toast?.contains(hit), hitName: hit ? `${hit.tagName.toLowerCase()}#${hit.id}.${String(hit.className).slice(0, 30)}` : null };
      });
      const g0 = await geo();
      check(g0.open && g0.cap, `${tag} the open card is capped on a phone (dpl-cap ${g0.capVar}, card ${g0.card.t}…${g0.card.b}, plate at ${g0.foot})`);
      check(g0.foot < h && g0.panel.h > 0, `${tag} the plate stands at the foot (top ${g0.foot})`);
      check(g0.card.b + 6 + 84 + 6 <= g0.foot + 1, `${tag} with no notice, room for one (84 px) is kept between the card (${g0.card.b}) and the plate (${g0.foot})`);
      // a notice, as the page's feed writes one (a warning's words: two or three lines on a phone)
      const words = lang === 'en' ? 'Warning: Cinder holds 3 of 3 flag castles and wins in 18 turns unless you take one back.' : '警告：シンダーが旗の城を3つのうち3つ持っています。1つ取り返さないと、あと 18 ターンで勝ちます。';
      await p.evaluate(t => { const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.innerHTML = `<div class="toast-body"><p class="toast-t">${t}</p></div>`; document.getElementById('feed').appendChild(d); }, words);
      await p.waitForTimeout(250); await frames(p, 4);
      const g1 = await geo();
      check(!!g1.toast && g1.toast.h > 20, `${tag} the notice is on screen (${g1.toast?.t}…${g1.toast?.b})`);
      check(!!g1.toast && g1.toast.b <= g1.foot + 1, `${tag} the notice ends above the plate (${g1.toast?.b} ≤ ${g1.foot})`);
      check(!!g1.toast && g1.toast.t >= g1.card.b - 1, `${tag} the notice lies under the open card, not over it (notice ${g1.toast?.t} ≥ card ${g1.card.b})`);
      check(g1.hit, `${tag} a tap at the notice's centre hits it (${g1.hitName})`);
      check(g1.cap && g1.card.b + 6 + g1.toast.h <= g1.foot + 7, `${tag} the card is capped so that this notice fits (card ${g1.card.b} + notice ${g1.toast?.h} ≤ plate ${g1.foot})`);
      if (g1.scrolls) binding.push(tag);
      await finish(x, tag);
    }
    // (not empty: on the small phones the cap is what keeps the card short — the card scrolls inside)
    check(binding.length >= 2, `N the cap binds (the card scrolls inside) on ${binding.length} of 8: ${binding.join(' ')}`);
  }

  // ------------------------------------------------------------------------------------------------ M
  if (opt.only.includes('M')) {
    for (const lang of ['en', 'ja']) for (const v of ['390x844', '375x667']) {
      const [w, h] = v.split('x').map(Number), tag = `[M ${lang} ${v}]`, x = await open({ w, h, touch: true, lang }), p = x.p;
      // the host card's March pressed: the hand with that host, and the March card (its "pick from the chart" foot)
      await p.evaluate(() => {
        const f = document.getElementById('frontier');
        const hand = document.createElement('div'); hand.className = 'hand';
        hand.innerHTML = '<button type="button" class="btn" data-act="hand-march" data-host="H7">March</button>';
        const pop = document.createElement('div'); pop.className = 'hand-pop'; pop.dataset.mode = 'card';
        pop.innerHTML = '<p style="margin:8px 10px">Where to march?</p><div class="pop-foot pop-far"><button type="button" class="btn small" data-act="hand-far" data-how="chart">World chart</button></div>';
        f.appendChild(hand); f.appendChild(pop);
      });
      await p.waitForTimeout(400); await frames(p, 4);
      // (demo-phone-layout2, owner r0ze 2026-11-30 Q-LP36-1 a: the list is folded behind ONE row, "March on a flag castle (n) ›",
      //  so the card stays short and the map shows above it; a tap on the row opens the list)
      const fold = await p.evaluate(() => { const b = document.querySelector('.hand-pop .dpl-castles .dpl-fold'), r = b?.getBoundingClientRect(); return b ? { text: b.querySelector('span')?.textContent, open: b.getAttribute('aria-expanded'), h: Math.round(r.height), rows: document.querySelectorAll('.hand-pop .dpl-castles li').length } : null; });
      check(!!fold && fold.text === TEXT[lang].castlesFold(NOT_HELD.length) && fold.open === 'false' && fold.rows === 0 && fold.h >= 44, `${tag} the castles are folded behind one row "${TEXT[lang].castlesFold(NOT_HELD.length)}" (≥ 44 px, no row shown: ${JSON.stringify(fold)})`);
      check(await tapAt(p, '.hand-pop .dpl-castles .dpl-fold'), `${tag} tapped the folded castle row`);
      await p.waitForTimeout(300); await frames(p, 4);
      check(await p.evaluate(() => document.querySelector('.hand-pop .dpl-castles .dpl-fold')?.getAttribute('aria-expanded')) === 'true', `${tag} the tap opened the castle list`);
      const rows = await p.evaluate(() => [...document.querySelectorAll('.hand-pop .dpl-castles li')].map(li => {
        const b = li.querySelector('button'), r = b.getBoundingClientRect();
        return { nation: Number(li.dataset.castle), name: li.querySelector('span')?.textContent, word: b.textContent, h: Math.round(r.height), host: b.dataset.host, p: b.dataset.p, q: b.dataset.q, tile: b.dataset.tile, before: !!li.closest('.dpl-castles')?.nextElementSibling?.classList.contains('pop-far') };
      }));
      const NAMES = { en: ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'], ja: ['アステル', 'ボレアリス', 'シンダー', 'ダンマール', 'エンバー', 'フィヨルダル'] }[lang];
      check(JSON.stringify(rows.map(r => r.nation)) === JSON.stringify(NOT_HELD), `${tag} the March card lists the castles the player does not hold, the own one a rival holds too (${rows.map(r => r.nation)} = ${NOT_HELD})`);
      check(rows.length > 0 && rows.every((r, i) => r.name === (i ? TEXT[lang].castle(NAMES[r.nation]) : TEXT[lang].castleLost) && r.word === TEXT[lang].march), `${tag} the first row "${TEXT[lang].castleLost}", each other "${TEXT[lang].castle(NAMES[1])}", with "${TEXT[lang].march}" (${rows.map(r => r.name).join(', ')})`);
      check(rows.every(r => r.h >= 44 && r.host === 'H7'), `${tag} each "March here" ≥ 44 px, for the host of the card (${rows.map(r => r.h)})`);
      check(rows.length > 0 && rows[0].before, `${tag} the castle list stands above the card's "pick from the chart" foot`);
      // tap the row of the own nation's castle (held by the rival Cinder): the order opens with that tile as destination
      for (const n of [0, 3, 'own']) {
        // (then that castle taken back: the list — read every 1.5 s, drawn when something on the page changes, as the game's
        //  countdown does every second — names it as the player's own and has it first)
        if (n === 'own') {
          await p.evaluate(player => { globalThis.__tg16.rec.castles[0].holder = player; }, REC.player);
          let own = null;
          for (let i = 0; i < 20 && own?.name !== TEXT[lang].castleOwn; i++) {
            await p.evaluate(i => { document.querySelector('.hand-pop p').textContent = `Where to march? (${i})`; }, i); await p.waitForTimeout(400);
            own = await p.evaluate(() => { const li = document.querySelector('.hand-pop .dpl-castles li'); return li && { nation: li.dataset.castle, name: li.querySelector('span').textContent, h: Math.round(li.querySelector('button').getBoundingClientRect().height), fold: document.querySelector('.hand-pop .dpl-castles .dpl-fold span').textContent }; });
          }
          check(own?.nation === '0' && own.name === TEXT[lang].castleOwn && own.h >= 44 && own.fold === TEXT[lang].castlesFold(NOT_HELD.length), `${tag} the own castle taken back: first in the list, "${TEXT[lang].castleOwn}", ≥ 44 px (${JSON.stringify(own)})`);
        }
        const c = castles.find(k => k.nation === (n === 'own' ? 0 : n)), sel = `.hand-pop [data-dpl-castle="${c.nation}"]`;
        await p.locator(sel).scrollIntoViewIfNeeded();
        const hit = await p.evaluate(s => { const b = document.querySelector(s), r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && b.contains(e); }, sel);
        check(hit, `${tag} castle ${n}'s "March here" answers a tap at its centre`);
        await p.evaluate(() => { globalThis.__tg16.dest = []; });
        check(await tapAt(p, sel), `${tag} tapped castle ${n}'s "March here"`);
        // (the page opens the order sheet for that host: its title appears)
        await p.evaluate(() => { const t = document.createElement('h2'); t.id = 'mc-title'; t.textContent = 'March'; document.getElementById('panel-body').appendChild(t); });
        await p.waitForTimeout(300); await frames(p, 4);
        const d = await p.evaluate(() => globalThis.__tg16.dest);
        check(d.length === 1 && Number(d[0].p) === c.p && Number(d[0].q) === c.q && Number(d[0].tile) === c.tile, `${tag} the order's destination is castle ${n}'s tile ${c.p},${c.q} #${c.tile} (${JSON.stringify(d)})`);
        await p.evaluate(() => document.getElementById('mc-title')?.remove());
        await p.waitForTimeout(200);
      }
      await finish(x, tag);
    }
  }
} finally { await browser.close(); }
check(off.length === 0, `no request left the site or the allowed sources (${off.length}${off.length ? `: ${[...new Set(off)].slice(0, 3).join(' ')}` : ''})`);
check(nonGet.length === 0, `no request but GET (${nonGet.length})`);
console.log(fails.length ? `\n${fails.length} check(s) failed` : '\nall phone layout checks passed');
process.exit(fails.length ? 1 : 0);
