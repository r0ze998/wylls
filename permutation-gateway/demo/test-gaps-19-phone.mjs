// test-gaps-19: #371 (demo-phone-layout2) in a real browser. Its own test file (web-frontier-demo-phone-layout2) pins
// source lines and the pure helpers; test-gaps-16-phone M taps the folded row open once. What a later edit could break
// with every CI line still green, checked here on the built game page (every script removed) with the real
// phonelayout.mjs + goalhud.mjs over a goal-record stub (the test-gaps-16-phone pattern; nothing signed, no world):
//   F  Q-LP36-1 a: the castle row folds again on a second tap, and the list is folded again whenever the March card goes
//      (a March card shown again starts folded); the folded card is shorter than the open one
//   R  the small-screen rule line: on a phone ≤ 700 px high the March card's rule line is not shown, on a taller phone it
//      is; (fix-loop40 Q-LP40-2 a: on a phone the far ways and the rule line are put away with the folded card); nothing of this on a wide page
//   H  Q-LP37-5 a: while a march is composed (the order sheet's #mc-title) the notices are held — hidden, the same nodes
//      kept — and shown again when the sheet goes; never on a wide page
//   G  Q-LP38-2 a: a guide press (plate .next-guide .next-row-go), then its card's Build / Train / Form taken (the page
//      closes the card) → the hand bar's × is pressed once; not without the guide press, not for a disabled or refused
//      order, not after the player's own ×, not on a wide page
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
  only: { type: 'string', default: 'F,R,H,G' },
} });
const fails = [];
let okN = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) okN++; else fails.push(what); };
const D = resolve(opt.dir) + sep, REPO = fileURLToPath(new URL('../../', import.meta.url));
// (the sources a fixture module may load: the two overlays and what they import — nothing else of the repo)
// (fix-loop40: goalhud.mjs reads the goal rule's pure progressOf from screens/demogoal.mjs — that one file, no import)
const SRC_OK = ['permutation-gateway/demo/src/', 'permutation-server/web/', 'permutation-gateway/screens/demoeconomy.mjs', 'permutation-gateway/screens/demogoal.mjs', 'permutation-gateway/screens/rules.mjs', 'permutation-gateway/screens/demowin.mjs', 'permutation-gateway/screens/demopot.mjs'];   // (fix-450: goalhud.mjs reads the science rate from rules.mjs and NATION_PATHS from demowin.mjs, #450)   // (item ㉑ economy: goalhud.mjs reads the great work's load rule from it — pure, imports fgeo.mjs only; as test-gaps-16-phone.mjs)   // (Pot PR 1: goalhud.mjs's pothud.mjs reads USDC_UNIT from demopot.mjs — pure, no imports)
const o = new URL(opt.origin).origin, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const FIXTURE = `${pre}frontier/test-gaps-19-phone.html`, BOOT = `${pre}__tg19/boot.mjs`, SRC = `${pre}__src/`;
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
globalThis.__tg16 = { dest: [], ready: false, closes: 0 };
// the hand bar's own × (app.mjs hand-close): counted, and the bar goes as the page's does
document.addEventListener('click', e => { if (e.target.closest?.('.hand [data-act="hand-close"]')) { globalThis.__tg16.closes++; delete document.body.dataset.hand; } });
const REC = ${JSON.stringify(REC)};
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


const fold = p => p.evaluate(() => { const b = document.querySelector('.hand-pop .dpl-castles .dpl-fold'); return b ? { open: b.getAttribute('aria-expanded'), rows: document.querySelectorAll('.hand-pop .dpl-castles li').length, popH: Math.round(document.querySelector('.hand-pop').getBoundingClientRect().height) } : null; });
const marchCard = (p, rule = true) => p.evaluate(rule => {
  const f = document.getElementById('frontier');
  const hand = document.createElement('div'); hand.className = 'hand';
  hand.innerHTML = '<button type="button" class="btn" data-act="hand-march" data-host="H7">March</button>';
  const pop = document.createElement('div'); pop.className = 'hand-pop'; pop.dataset.mode = 'card';
  pop.innerHTML = '<p class="pop-line" style="margin:8px 10px">Where to march?</p><div class="pop-foot pop-far"><button type="button" class="btn small" data-act="hand-far" data-how="chart">World chart</button><button type="button" class="btn small" data-act="hand-far" data-how="list">All destinations</button>' + (rule ? '<p class="pop-rule">A march takes turns; it can be seen on the way.</p>' : '') + '</div>';
  f.appendChild(hand); f.appendChild(pop);
}, rule);
const settle = async (p, ms = 350) => { await p.waitForTimeout(ms); await frames(p, 4); };

try {
  // ------------------------------------------------------------------------------------------------ F
  if (opt.only.includes('F')) {
    for (const lang of ['en', 'ja']) for (const v of ['390x844', '375x667']) {
      const [w, h] = v.split('x').map(Number), tag = `[F ${lang} ${v}]`, x = await open({ w, h, touch: true, lang }), p = x.p;
      await marchCard(p); await settle(p, 450);
      const f0 = await fold(p);
      check(f0?.open === 'false' && f0.rows === 0, `${tag} the March card's castles start folded (${JSON.stringify(f0)})`);
      check(await tapAt(p, '.hand-pop .dpl-castles .dpl-fold'), `${tag} tapped the folded row`); await settle(p);
      const f1 = await fold(p);
      check(f1?.open === 'true' && f1.rows === NOT_HELD.length, `${tag} open: ${NOT_HELD.length} castle rows (${JSON.stringify(f1)})`);
      check(f1 && f0 && f0.popH < f1.popH, `${tag} the folded card is shorter than the open one (${f0?.popH} < ${f1?.popH})`);
      check(await tapAt(p, '.hand-pop .dpl-castles .dpl-fold'), `${tag} tapped the open row`); await settle(p);
      const f2 = await fold(p);
      check(f2?.open === 'false' && f2.rows === 0, `${tag} a second tap folds the list again (${JSON.stringify(f2)})`);
      // open, then the March card goes (the page closes it) and comes back: folded again
      await tapAt(p, '.hand-pop .dpl-castles .dpl-fold'); await settle(p);
      check((await fold(p))?.open === 'true', `${tag} opened again`);
      await p.evaluate(() => { document.querySelector('.hand-pop').style.display = 'none'; }); await settle(p, 500);
      await p.evaluate(() => { document.querySelector('.hand-pop').style.display = ''; }); await settle(p, 500);
      const f3 = await fold(p);
      check(f3?.open === 'false' && f3.rows === 0, `${tag} the March card gone and back: the list starts folded again (${JSON.stringify(f3)})`);
      // the card's other content changes (the far ways replaced) but the card stays: the open list stays open
      await tapAt(p, '.hand-pop .dpl-castles .dpl-fold'); await settle(p);
      await p.evaluate(() => { document.querySelector('.hand-pop .pop-line').textContent = 'Where to march now?'; }); await settle(p, 500);
      check((await fold(p))?.open === 'true', `${tag} while the March card stays, the open list stays open`);
      await finish(x, tag);
    }
  }

  // ------------------------------------------------------------------------------------------------ R
  if (opt.only.includes('R')) {
    for (const lang of ['en', 'ja']) for (const [v, touch, phone, short] of [['375x667', true, true, true], ['360x640', true, true, true], ['390x844', true, true, false], ['412x915', true, true, false], ['1440x900', false, false, false], ['820x1180', true, false, false]]) {
      const [w, h] = v.split('x').map(Number), tag = `[R ${lang} ${v}]`, x = await open({ w, h, touch, lang }), p = x.p;
      await marchCard(p); await settle(p, 450);
      const r = await p.evaluate(() => {
        const pop = document.querySelector('.hand-pop'), rule = pop.querySelector('.pop-rule'), bs = [...pop.querySelectorAll('.pop-far > .btn')].map(b => b.getBoundingClientRect());
        return { march: pop.classList.contains('dpl-march'), rule: getComputedStyle(rule).display !== 'none' && rule.getClientRects().length > 0, side: bs.length === 2 && Math.abs(bs[0].top - bs[1].top) < 2 && bs[1].left >= bs[0].right - 1, btnH: bs.map(b => Math.round(b.height)) };
      });
      check(r.march === phone, `${tag} the March card is ${phone ? '' : 'not '}marked dpl-march (${r.march})`);
      // (fix-loop40, owner r0ze 2026-11-30 Q-LP40-2 (a): on a phone the March card folds to its title row + the castle row —
      //  the rule line and the far ways are put away so the map shows; a wide page keeps them)
      check(r.rule === (!phone && !short), `${tag} the rule line is ${phone ? 'put away (the card folded)' : 'shown'} (${r.rule})`);
      if (phone) check(r.btnH.every(b => b === 0), `${tag} the far ways are put away with the folded card (${r.btnH})`);
      await finish(x, tag);
    }
  }

  // ------------------------------------------------------------------------------------------------ H
  if (opt.only.includes('H')) {
    for (const lang of ['en', 'ja']) for (const [v, touch, phone] of [['375x667', true, true], ['390x844', true, true], ['1440x900', false, false]]) {
      const [w, h] = v.split('x').map(Number), tag = `[H ${lang} ${v}]`, x = await open({ w, h, touch, lang }), p = x.p;
      await p.evaluate(() => { for (const t of ['Borealis took a camp.', 'Host formed.', 'Ember marches.']) { const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.innerHTML = `<div class="toast-body"><p class="toast-t">${t}</p></div>`; document.getElementById('feed').appendChild(d); } globalThis.__tg19first = document.getElementById('feed').firstElementChild; });
      await settle(p);
      const look = () => p.evaluate(() => { const f = document.getElementById('feed'), t = f.firstElementChild; return { hold: f.hasAttribute('data-dpl-hold'), vis: getComputedStyle(f).visibility, tvis: t ? getComputedStyle(t).visibility : null, n: f.childElementCount, same: t === globalThis.__tg19first }; });
      const a = await look();
      check(!a.hold && a.vis === 'visible' && a.n === 3, `${tag} before: 3 notices shown (${JSON.stringify(a)})`);
      // the order sheet opens (the page writes its title)
      await p.evaluate(() => { const t = document.createElement('h2'); t.id = 'mc-title'; t.textContent = 'March'; document.getElementById('panel-body').appendChild(t); });
      await settle(p, 500);
      const b = await look();
      if (phone) check(b.hold && b.vis === 'hidden' && b.tvis === 'hidden' && b.n === 3 && b.same, `${tag} composing: the notices are held (hidden, the same 3 kept) (${JSON.stringify(b)})`);
      else check(!b.hold && b.vis === 'visible' && b.n === 3, `${tag} a wide page never holds them (${JSON.stringify(b)})`);
      // a notice that arrives while composing is held too, and kept
      await p.evaluate(() => { const d = document.createElement('div'); d.className = 'toast'; d.innerHTML = '<div class="toast-body"><p class="toast-t">Cinder marches.</p></div>'; document.getElementById('feed').appendChild(d); });
      await settle(p);
      const c = await look();
      if (phone) check(c.hold && c.vis === 'hidden' && c.n === 4, `${tag} a notice arriving while composing is held too (${JSON.stringify(c)})`);
      // sent / put away: the sheet goes
      await p.evaluate(() => document.getElementById('mc-title')?.remove());
      await settle(p, 500);
      const d = await look();
      check(!d.hold && d.vis === 'visible' && d.n === 4 && d.same, `${tag} the sheet gone: all 4 notices shown again, as they were (${JSON.stringify(d)})`);
      await finish(x, tag);
    }
  }

  // ------------------------------------------------------------------------------------------------ G
  if (opt.only.includes('G')) {
    // the plate's guide row, the hand bar with its ×, and the hand card (#hand-pop) of `act`
    const guidePage = (p, act) => p.evaluate(act => {
      const f = document.getElementById('frontier'), body = document.getElementById('panel-body');
      body.insertAdjacentHTML('afterbegin', '<div class="next-guide"><div class="next-row next-train"><button type="button" class="next-row-go">Guide 3/6 · Train</button></div></div>');
      const hand = document.createElement('div'); hand.className = 'hand';
      hand.innerHTML = '<button type="button" class="btn" data-act="hand-close" aria-label="Close">×</button>';
      const pop = document.createElement('div'); pop.className = 'hand-pop'; pop.id = 'hand-pop'; pop.dataset.pop = act;
      pop.innerHTML = `<button type="button" class="btn" data-act="${act}">${act}</button>`;
      f.appendChild(hand); f.appendChild(pop); document.body.dataset.hand = 'village';
    }, act);
    const press = (p, sel) => p.evaluate(s => document.querySelector(s).click(), sel);
    // the page takes the order: it closes the card (app.mjs handOrder: FS.hand.pop = null → data-pop '')
    const taken = p => p.evaluate(() => { document.getElementById('hand-pop').dataset.pop = ''; });
    const closes = p => p.evaluate(() => globalThis.__tg16.closes);
    const cases = [
      ['train taken after the guide press', 'train', { guide: true }, 1],
      ['build taken after the guide press', 'build', { guide: true }, 1],
      ['form (muster) taken after the guide press', 'muster', { guide: true }, 1],
      ['no guide press', 'train', {}, 0],
      ['a disabled order (aria-disabled)', 'train', { guide: true, disabled: true }, 0],
      ['a refused order (the card stays)', 'train', { guide: true, refused: true }, 0],
      ["the player's own × after the guide press", 'train', { guide: true, own: true }, 1],
    ];
    for (const lang of ['en', 'ja']) for (const [v, touch, phone] of [['375x667', true, true], ['1440x900', false, false]]) for (const [what, act, o, want] of cases) {
      if (!phone && want === 0) continue;
      const [w, h] = v.split('x').map(Number), tag = `[G ${lang} ${v} ${what}]`, x = await open({ w, h, touch, lang }), p = x.p;
      await guidePage(p, act); await settle(p, 200);
      if (o.guide) await press(p, '.next-guide .next-row-go');
      if (o.own) { await press(p, '.hand [data-act="hand-close"]'); await p.evaluate(() => { document.body.dataset.hand = 'village'; }); }
      if (o.disabled) await p.evaluate(a => document.querySelector(`#hand-pop [data-act="${a}"]`).setAttribute('aria-disabled', 'true'), act);
      await press(p, `#hand-pop [data-act="${act}"]`);
      if (!o.refused) await taken(p);
      await p.waitForTimeout(1200);
      const n = (await closes(p)) - (o.own ? 1 : 0), expect = phone ? (o.own ? 0 : want) : 0;
      check(n === expect, `${tag}: the hand bar's × pressed ${expect} time(s) (${n})`);
      if (phone && expect === 1) check(await p.evaluate(() => !document.body.dataset.hand), `${tag}: the hand bar is closed`);
      // the next order with no new guide press: nothing more
      if (phone && expect === 1) {
        await p.evaluate(a => { document.body.dataset.hand = 'village'; document.getElementById('hand-pop').dataset.pop = a; }, act);
        await press(p, `#hand-pop [data-act="${act}"]`); await taken(p); await p.waitForTimeout(800);
        check((await closes(p)) - (o.own ? 1 : 0) === 1, `${tag}: a later order with no new guide press closes nothing`);
      }
      await finish(x, tag);
    }
    // the refused order: the card stays, then (later, inside the 8 s wait) it is taken → closed then; after 8 s, never
    for (const lang of ['en']) {
      const tag = `[G ${lang} 375x667 refused, then taken late]`, x = await open({ w: 375, h: 667, touch: true, lang }), p = x.p;
      await guidePage(p, 'train'); await settle(p, 200);
      await press(p, '.next-guide .next-row-go'); await press(p, '#hand-pop [data-act="train"]');
      await p.waitForTimeout(9000); await taken(p); await p.waitForTimeout(800);
      check((await closes(p)) === 0, `${tag}: taken only after the 8 s wait: nothing closed (${await closes(p)})`);
      await finish(x, tag);
    }
  }
} finally { await browser.close(); }
check(off.length === 0, `no request left the site or the allowed sources (${off.length}${off.length ? `: ${[...new Set(off)].slice(0, 3).join(' ')}` : ''})`);
check(nonGet.length === 0, `no request but GET (${nonGet.length})`);
console.log(fails.length ? `\n${fails.length} check(s) failed` : `\nall test-gaps-19 phone checks passed (${okN} ok)`);
process.exit(fails.length ? 1 : 0);
