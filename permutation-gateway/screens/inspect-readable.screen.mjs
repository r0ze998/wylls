// The selection inspector (hud/inspect.mjs) is readable (p3-inspect-phone-readability, 2026-12-25): the real game page and
// the spectator's page on the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at
// 390 x 844 and 1440 x 900, in both languages. Each kind of selection is put in the page's own store and drawn by the page
// itself, its fold open. Measured: nothing is cut, runs out of the sheet or lies over other words, no word is on two lines,
// every key is large enough, stands clear of its neighbours and of the bars, and words stand out from their ground (4.5:1,
// the ground read from the picture). Then the pin, "clear" and "show" are pressed. Muted; nothing is signed or sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>   ONLY=<states, by commas>
//   SCREEN_FILE=<another inspect.mjs to try instead: main's shows the faults>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { faint, steady, until } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, CARD = '#panel .inspect';
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

/** state → what must be on the card in it, so that no state is measured in name only. */
const STATES = {
  own: '[data-act="holding-pick"]', rival: '.c-side [data-rel-tag="hostile"]', friend: '.c-side [data-rel-tag="ally"]', 'rival-host': '.insp-hosts li:nth-child(3)', city: '.c-head', camp: '.fact-chips .chip-ok', open: '.conquest-outpost',
  keep: '.kp-contest', province: '.facts .row:nth-child(2)', land: '.fact-chips .chip:nth-child(2)', territory: '.fact-chips .chip', water: '.fact-chips .chip-ok', vault: '.c-side .chip', wide: '[data-act="wide-select"]',
  seen: '.insp-survey', unseen: '.insp-survey', unopened: '.c-head', failed: '.insp-read .notice.error', missing: '.insp-read [data-act]', idle: '.insp-read', waiting: '.insp-read', ring: '[data-read="ring"]',
};
/** The spectator belongs to no nation: no village is hostile or friendly to them. */
const SPECTATE = { rival: '.c-side .chip', 'rival-host': STATES['rival-host'], camp: STATES.camp, province: STATES.province };
/** Put one selection in the page's store and draw it (`brief`: the one line on a dock screen). */
async function put([state, full]) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), { hostId } = await import('/frontier/faddr.mjs');
  const keep = globalThis.__keep ??= Object.fromEntries(['holdings', 'provinces', 'provinceReads', 'overviews', 'season', 'survey', 'roster', 'sample', 'conquest', 's1', 'plots', 'wideStatus', 'wideHoldings', 'pins', 'marches'].map(k => [k, FS[k]]));
  Object.assign(FS, keep, { compose: null, explore: null, hand: null, report: null, inspectOpen: true, guideOpen: false, provinces: new Map(keep.provinces), provinceReads: new Map() });
  const P = 2, Q = 0, key = `${P},${Q}`, env = keep.provinces.get(key), prov = env.province, sites = Array.from(prov.sites), me = FS.citizen?.faction ?? 0, foe = 5, bell = FS.nowBell, mine = prov.entries.find(e => e.unit === 0 && e.state === 1);
  const level = n => { if (keep.survey) FS.survey = { ...keep.survey, showAll: false, levelOf: () => n, province: () => ({ kind: 'sight', max: n, min: n, sig: String(n), sig2: String(n) }) }; };
  const home = over => FS.provinces.set(key, { ...env, ...over, province: { ...prov, ...over.province } });
  const site = (j, m) => prov.siteMirror.map((x, i) => (i === j ? { ...x, ...m } : x));
  const pick = (idx, p = P, q = Q) => { FS.selected = { p, q, ...(idx === null ? {} : { idx }) }; };
  level(3);
  const village = { state: 1, faction: foe, order: 2, tier: 3, gen: 0, garrison: 1234567000, shieldUntilBell: bell + 40 }, pact = 1n << BigInt(me * 8 + foe);
  const hosts = n => Array.from({ length: n }, (_, i) => ({ ...mine, id: hostId({ p: P, q: Q, site: 8, gen: 0, seq: 90 + i }), tile: sites[8], faction: (foe + i) % 6, unit: [5, 0, 4, 2][i], troops: [1234567000, 98765000, 400000, 100000][i], state: i === 1 ? 2 : 1 }));
  const lord = { ownerOf: () => ({ tag: 0x5eed_1234n, tier: 3 }), tierOf: () => 3 };
  if (state === 'own') { pick(sites[3]); home({ province: { siteMirror: site(3, { tier: 3 }) } }); }
  if (['rival', 'friend', 'rival-host'].includes(state)) {
    pick(sites[8]); FS.roster = lord;
    home({ province: { siteMirror: site(8, village), relations: state === 'friend' ? pact : 0n, resolveSummary: { ...prov.resolveSummary, bell: bell - 1 }, entries: state === 'rival-host' ? [...prov.entries, ...hosts(4)] : prov.entries } });
    FS.sample = { ...(keep.sample ?? {}), plots: true }; FS.plots = { v: 1, others: [{ p: P, q: Q, site: 8, plots: [0, 1, 2, 3, 4, 5].map(item => ({ item, copies: [0, 0] })) }] };
  }
  // (whose village it is comes from the ring's overview)
  if (['rival', 'friend', 'rival-host'].includes(state)) FS.overviews = new Map([...keep.overviews].map(([d, o]) => [d, { ...o, provinces: o.provinces.map(x => (x.p === P && x.q === Q ? { ...x, owners: Array.from(x.owners, (f, j) => (j === 8 ? foe : f)), sites: Array.from(x.sites, (f, j) => (j === 8 ? 1 : f)) } : x)) }]));
  if (state === 'city') { pick(sites[5]); home({ province: { siteMirror: site(5, { state: 5, garrison: 400000 }) } }); }
  if (state === 'camp') { pick(prov.camp.tile); FS.sample = { ...(keep.sample ?? {}), camps: { v: 1, lootMilli: { food: 9000, ore: 9000, gold: 9000 }, regrowBells: 72 } }; }
  if (['open', 'keep'].includes(state)) {
    FS.season = { ...keep.season, programVersion: 3, conquestParams: { keepBells: 72, continuous: 1 } }; pick(state === 'open' ? sites[5] : 30);
    const k = { p: P, q: Q, tile: 30, holder: foe, troops: 29999, heartland: false, consolidatedUntil: 0, contender: me, progress: 6, requiredBells: 72, asOfBell: bell };
    FS.conquest = { status: 'ready', control: null, keeps: new Map([[key, k]]), history: new Map(), events: [], standings: null, final: null, reach: null, outpost: null };
  }
  if (state === 'province') pick(null);
  if (state === 'land') { pick(5); const owners = Array(61).fill(foe), by = Array(61).fill(me), count = Array(61).fill(31); home({ land: { p: P, q: Q, owners, village: new Set(), totals: [], claimed: [], by, count } }); }
  if (state === 'territory') { pick(5); FS.sample = { ...(keep.sample ?? {}), territory: { mode: 'arrival-control' } }; home({ sampleTerritory: { v: 1, owners: Array(61).fill(foe), since: Array(61).fill(1), totals: [], changes: [], history: [] } }); }
  if (state === 'vault') { pick(5); FS.s1 = { caravans: { vaults: [{ p: P, q: Q, tile: 5, faction: foe, ownerTag: '77' }], moving: [] }, structures: { structures: [] } }; }
  if (state === 'wide') { pick(null); FS.wideStatus = 'ready'; FS.wideHoldings = { ...(keep.wideHoldings ?? {}), slots: [{ inventorySlot: 2, status: 'captured', holding: { p: P, q: Q } }] }; }
  if (state === 'seen') { pick(sites[7]); level(2); }
  if (state === 'unseen') { pick(5); level(1); }
  if (state === 'unopened') pick(5, 60, -20);
  const reads = { failed: { state: 'failed', code: 'HeraldUnreachable' }, missing: { state: 'missing' }, idle: null, waiting: { state: 'waiting' } };
  if (state in reads) { pick(5); FS.provinces.delete(key); if (reads[state]) FS.provinceReads.set(key, reads[state]); }
  if (state === 'ring') { pick(5); FS.overviews = new Map(); }
  if (state === 'brief') { pick(sites[7]); FS.tab = 'holding'; } else FS.tab = 'map';
  const draw = async () => { invalidate('panel'); await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))); };
  if (state === 'water') {
    FS.sample = { ...(keep.sample ?? {}), water: { fish: 12, fishMax: 36, fishReach: 3, farm: 12, mint: 8 } };
    const at = globalThis.__water, tries = at ? [at] : [...keep.provinces.values()].flatMap(e => Array.from({ length: 61 }, (_, i) => [i, e.province.p, e.province.q]));
    for (const t of tries) { pick(...t); await draw(); if (document.querySelector('#panel .fact-chips .chip-ok')) { globalThis.__water = t; break; } }
  }
  await draw();
  const panel = document.getElementById('panel'); if (full && panel.dataset.sheet && panel.dataset.sheet !== 'full') document.querySelector('[data-sheet-handle]').click();
  for (const d of document.querySelectorAll('#panel .inspect details')) d.open = true;
}

/** What is wrong with the card as drawn. */
function measure([sel, min]) {
  const card = document.querySelector(sel); if (!card) return null;
  const box = document.getElementById('panel-body'), out = [], broken = [], say = t => t.replace(/\s+/g, ' ').trim().slice(0, 60);
  card.scrollIntoView({ block: 'start' });
  const B = box.getBoundingClientRect(), shown = e => e.checkVisibility() && !e.closest('.visually-hidden') && e.getClientRects().length, all = [card, ...card.querySelectorAll('*')].filter(shown);
  const nodes = []; { const w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && shown(n.parentElement)) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (box.scrollWidth > box.clientWidth + 1) out.push(`the sheet scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  for (const e of all) {
    if (e.getBoundingClientRect().right > B.left + box.clientLeft + box.clientWidth + 1) out.push(`past the sheet's side: ${say(e.textContent)}`);
    if (e.clientWidth && e.scrollWidth > e.clientWidth + 1) out.push(`cut: ${say(e.textContent)} (${e.className} ${e.scrollWidth} > ${e.clientWidth})`);
  }
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    if (a.left < B.left - .5 || a.right > B.right + .5) out.push(`out of the sheet: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  // (「何もない州と|いう」 and 「図に|しています」 are breaks between phrases, though the word list reads 「という」 and 「にし」 as words)
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && !['という', 'にし'].includes(w.segment) && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${w.segment} in ${say(n.data.slice(Math.max(0, w.index - 14)))}`);
  // a chip or a picture over words that are not its own, or squeezed out of its shape
  for (const c of all.filter(e => e.matches('.chip, .ic, img, canvas'))) {
    const r = c.getBoundingClientRect();
    for (const [b, n] of words) if (!c.contains(n.parentElement) && Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 4) out.push(`${say(c.textContent) || c.tagName} drawn over words: ${say(n.data)}`);
    if (c.matches('.ic') && r.width < r.height * .8) out.push(`a mark squeezed to ${r.width.toFixed(1)} x ${r.height.toFixed(1)}: ${say(c.parentElement.textContent)}`);
  }
  const keys = all.filter(e => e.matches('button, summary, a[href], input, select'));
  for (const k of keys) {
    const r = k.getBoundingClientRect(), name = say(k.getAttribute('aria-label') || k.textContent);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    const on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2;
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && on(o.getBoundingClientRect())) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  // each line and key can be brought clear of the bars around the sheet
  for (const e of all.filter(x => x.matches('p, h3, h4, li, dt, dd, button, summary, .chip'))) {
    e.scrollIntoView({ block: 'center' });
    const q = [...e.getClientRects()].find(r => r.width > 1), hit = q && document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (q && !e.contains(hit) && !hit?.contains(e)) out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent)}`);
  }
  card.scrollIntoView({ block: 'start' });
  return { out: [...new Set(out)], broken: [...new Set(broken)], keys: keys.map(k => { const r = k.getBoundingClientRect(); return [say(k.getAttribute('aria-label') || k.textContent), Math.round(r.width), Math.round(r.height)]; }), text: card.innerText };
}
/** The card's words in sight now, clear of the shade under the sheet's title, with their ink. */
function inkNow([sel, from]) {
  const card = document.querySelector(sel); if (!card) return null;
  const body = document.getElementById('panel-body'), box = body.scrollHeight > body.clientHeight + 1 ? body : body.closest('#panel');
  card.scrollIntoView({ block: 'start' }); if (from) box.scrollTop += from - 40; else box.scrollTop = 0;
  const B = box.getBoundingClientRect(), boxes = [], w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility() || e.closest('.visually-hidden, :disabled')) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    for (const r of g.getClientRects()) if (r.width > 1 && [r.y + 1, r.bottom - 1].every(y => document.elementFromPoint(r.x + r.width / 2, y)?.closest(sel)) && (!box.scrollTop || document.elementFromPoint(r.x + r.width / 2, r.y - 24)?.closest('#panel-body'))) boxes.push({ t: n.data.replace(/\s+/g, ' ').trim().slice(0, 50), x: r.x, y: r.y, w: r.width, h: r.height, at: Math.round(r.y - card.getBoundingClientRect().y), color: getComputedStyle(e).color });
  }
  return { boxes, more: box.scrollTop + box.clientHeight < box.scrollHeight - 1, step: Math.round(B.height * .5) };
}
/** Each word's contrast against the ground in the picture. */
const contrast = (page, png, boxes, scale) => page.evaluate(async ([b64, bs, k]) => {
  const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
  const g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); g.drawImage(bmp, 0, 0);
  const lum = ([r, gr, b]) => { const f = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f(r) + .7152 * f(gr) + .0722 * f(b); };
  return bs.map(b => {
    const ink = lum(b.color.match(/[\d.]+/g).slice(0, 3).map(Number)), d = g.getImageData(Math.round(b.x * k), Math.round(b.y * k), Math.max(1, Math.round(b.w * k)), Math.max(1, Math.round(b.h * k))).data, ls = [];
    for (let i = 0; i < d.length; i += 4) ls.push(lum([d[i], d[i + 1], d[i + 2]]));
    // the ground: the middle of the half of the pixels that are furthest from the ink
    ls.sort((p, q) => Math.abs(q - ink) - Math.abs(p - ink)); const bg = ls[Math.floor(ls.length / 4)];
    return { t: b.t, at: b.at, ratio: +((Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05)).toFixed(2) };
  });
}, [png.toString('base64'), boxes, scale]);

const only = process.env.ONLY?.split(',') ?? null;
describe('the selection inspector', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) for (const file of ['index', 'spectate']) test(`${name}, ${lang}, ${file}`, { timeout: 600_000 }, async () => {
  const phone = name === 'phone', scale = phone ? 2 : 1, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(10_000);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], posts = [], log = {}, faults = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    if (process.env.SCREEN_FILE) await page.route('**/frontier/hud/inspect.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.SCREEN_FILE) }));
    await page.bringToFront();
    await page.goto(`${NK.pageBase(port)}/frontier/${file}.html`, { timeout: 30_000 });
    if (file === 'index') await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await until(page, async () => { const { FS } = await import('/frontier/fstate.mjs'); return FS.provinces?.get('2,0')?.province && FS.overviews?.size; }, null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    await page.evaluate(() => { const x = new CSSStyleSheet(); x.replaceSync('#feed, #mile-banner, #stale-banner, .banner.error { display: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; });
    // (while the states are looked at, the page's own next reads wait: they would draw the world's records over the state)
    const reads = u => /^\/(h|gw)\//.test(u.pathname), hold = () => {};
    await page.route(reads, hold); await page.waitForTimeout(300);
    const look = async (label, state, sel, sign, full) => {
      let m = null;
      // (a read held above gives up after its 12 s, and the page draws its own answer over the state, also between measuring and a picture: then from the start)
      for (let tries = 0, whole = false; tries < 6 && !whole; tries++) {
        await page.evaluate(put, [state, full]); if (full && phone) await page.waitForTimeout(350); if (!await page.locator(sign).count()) continue;
        const now = await page.evaluate(measure, [sel, min]); if (!now || !await page.locator(sign).count()) continue;
        m = now; m.contrast = []; whole = true;
        for (let i = 0, from = 0; i < 6; i++) {
          // (the sheet may still be moving, or its pictures arriving: looked at once it stands)
          let w = await page.evaluate(inkNow, [sel, from]); if (!w) { whole = false; break; }
          for (let n = 0, was = ''; n < 20 && was !== JSON.stringify(w); n++) { was = JSON.stringify(w); await page.waitForTimeout(60); w = await page.evaluate(inkNow, [sel, from]); }
          let png; [w, png] = await steady(page, sel, () => page.evaluate(inkNow, [sel, from]), () => page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${file}-${label}${i ? `-${i}` : ''}.png` } : {})); if (!w) { whole = false; break; }
          m.contrast.push(...await contrast(blank, png, w.boxes, scale)); if (!w.more) break; from += w.step;
        }
        if (!await page.locator(sign).count()) whole = false;
      }
      if (!m) { faults.push(`${label}: ${sign} is not on the screen: ${await page.evaluate(() => document.getElementById('panel-body')?.innerText.slice(0, 300))}`); return; }
      log[label] = m; if (!m.contrast.length) faults.push(`${label}: no words were read from the picture`);
      for (const x of m.out) faults.push(`${label}: ${x}`);
      for (const x of m.broken) faults.push(`${label}: a word on two lines: ${x}`);
      for (const c of faint(m.contrast)) faults.push(`${label}: contrast ${c.ratio}: ${c.t}`);
      if (/ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i.test(m.text)) faults.push(`${label}: a word that must not be said: ${m.text}`);
    };
    const signs = file === 'index' ? STATES : SPECTATE, states = Object.keys(signs).filter(s => !only || only.includes(s));
    if (phone && file === 'index') for (const s of states.filter(x => ['own', 'rival', 'camp', 'open', 'keep', 'wide'].includes(x))) await look(`${s}-rest`, s, CARD, `${CARD} .c-head`, false);
    for (const s of states) await look(s, s, CARD, `${CARD} ${signs[s]}`, true);
    if (file === 'index') await look('brief', 'brief', '#panel .sel-brief', '#panel .sel-brief', true);
    if (file === 'index' && !only) {
      // "show" opens the card, the pin is set, "clear" puts the selection away: real presses, none of them sends anything
      const press = async q => { const k = page.locator(q).first(); await k.scrollIntoViewIfNeeded(); await (phone ? k.tap() : k.click()); };
      await page.evaluate(put, ['brief', true]); await press('#panel .sel-brief [data-act="sel-open"]'); await page.locator(CARD).waitFor();
      await page.evaluate(put, ['seen', true]); const pin = page.locator(`${CARD} [data-act="pin-toggle"]`), before = await pin.innerText();
      await press(`${CARD} [data-act="pin-toggle"]`); await page.waitForFunction(([q, t]) => { const k = document.querySelector(q); return k && k.textContent.trim() !== t.trim(); }, [`${CARD} [data-act="pin-toggle"]`, before]);
      await page.evaluate(put, ['brief', true]); await press('#panel .sel-brief [data-act="sel-clear"]'); await page.locator('#panel .sel-brief').waitFor({ state: 'detached' });
    }
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${file}.json`, JSON.stringify({ faults, log }, null, 1));
    assert.deepEqual(faults, []);
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
