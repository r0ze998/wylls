// What S1 adds to the village and to a chosen tile is readable (p3-s1-phone-readability, 2026-12-25): screens/s1.mjs on
// the real game page over the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key). The
// season record says S1 (layout 2, program_version 4); the lists, the province and the hosts of each state are put in the
// page's own store and drawn by the page's own screens, every fold open: the village's 「交易と防備」 card, and the tile's
// part of the selection sheet. Measured at 390 x 844 and 1440 x 900, in both languages: nothing is cut, runs out of the
// sheet or lies over other words, no Japanese word is on two lines, words stand out from the paper, the chosen place of a
// list is read whole, every key is large enough and clear of the bars. Then a start is chosen and a fold closed. Muted;
// nothing is sent.
// KNOWN, NOT FIXED: the browser's own phrase rule may break 「ないという意味ではありません」 as 「ないと|いう」: let through.
//   PORT=<port> (default: any free one)   SCREEN_FILE=<another s1.mjs to try instead: main's shows the faults>
//   SHOTS=<directory>   SHOT_STATES=<states to picture, by commas>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { decodeAccount, encodeAccount } from '../../permutation-server/web/sdk/frontier/codec.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null;
let srv, browser;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding');
  srv.seasonWith(r => ({ ...r, bytes_b64: Buffer.from(encodeAccount('Season', { ...decodeAccount('Season', Buffer.from(r.bytes_b64, 'base64'), { profile: 1 }), PROGRAM_VERSION: 4, LAYOUT_VERSION: 2 }, { profile: 2 })).toString('base64') }));
  browser = await chromium.launch(muted(NK.launchOptions(Number(new URL(srv.url).port)))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function quiet() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}

/** state → what must be on the screen in it. The village's card first, then the tile's part. */
const VILLAGE = {
  bare: '#hp-trade [data-fold="s1-nation"]', full: '#hp-trade [data-form="s1-fort"]', vote: '#hp-trade [data-act="s1-vote"]', out: '#hp-trade [data-act="s1-readmit"]', off: '#s1-caravan-off',
  unread: '#hp-trade .s1-read [data-feed="nations"]', stale: '#hp-trade .s1-read [data-act="s1-reread"]', 'plan-dst': '#hp-trade [data-plan="dst"]', 'plan-src': '#hp-trade [data-plan="src"]', 'plan-fort': '#hp-trade [data-plan="fort"]', 'plan-lost': '#hp-trade [data-plan="lost"]',
};
const TILE = {
  build: '.s1-tile [data-act="s1-structure"]', poor: '.s1-tile .s1-offer .blocked', camp: '.s1-tile .s1-offer .blocked', 'own-vault': '.s1-tile [data-act="s1-plan"][data-role="src"]', 'own-fort': '.s1-tile [data-act="s1-plan"][data-role="fort"]',
  'their-vault': '.s1-tile [data-act="s1-seize"]', 'their-fort': '.s1-tile .s1-seize .blocked', raid: '.s1-tile [data-act="s1-raid"]', 'raid-late': '.s1-tile [data-act="s1-raid"]:disabled', stop: '.s1-tile [data-act="s1-raid-open"]',
  siege: '.s1-tile .s1-siege', 'siege-far': '.s1-tile .s1-siege .blocked', city: '.s1-tile .s1-siege', expel: '.s1-tile [data-act="s1-expel"]',
};
async function put(state) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), { ownTag } = await import('/frontier/people/ui.mjs'), { caravanId } = await import('/frontier/map/s1marks.mjs');
  const keep = globalThis.__keep ??= { holdings: FS.holdings, citizen: FS.citizen, env: FS.provinces.get('2,0'), localPlay: FS.localPlay };
  const over = (o, x) => { const n = Object.create(Object.getPrototypeOf(o), Object.getOwnPropertyDescriptors(o)); for (const [k, v] of Object.entries(x)) Object.defineProperty(n, k, { value: v, enumerable: true, writable: true, configurable: true }); return n; };
  const me = String(ownTag(FS)), them = '987654321', h0 = keep.holdings[0], P = keep.env.province, bell = FS.nowBell, mine = FS.citizen.faction, big = v => BigInt(v);
  const poor = state === 'poor' || state === 'siege-far', nation = ['full', 'vote', 'out'].includes(state);
  FS.holdings = [over(h0, { reserve: [29_999, 0, 0, 0, 0, 0, 0, 0], production: h0.production.map((v, i) => (i === 4 && state === 'full' ? big(8000) : v)), stores: h0.stores.map((s, i) => ({ ...s, value: big(poor ? 1000 : state === 'full' && i === 3 ? 0 : 39_999_000), cap: big(40_000_000), rate: big(0) })) })];
  FS.citizen = over(keep.citizen, { joinBell: ['vote', 'out'].includes(state) || state === 'plan-dst' ? -1000 : 2, voted: [0, 12, 0, 0], ...(poor ? { vaults: 9, towers: 2, palisades: 4, forts: 1 } : {}) });
  // the tile looked at, and who stands there: 40 (open land), 32 (a camp), 26 (another nation's village), 19 (a site)
  const at = state === 'camp' ? 32 : state === 'siege' || state === 'siege-far' ? 26 : state === 'city' || state === 'expel' ? 19 : 40, here = ['their-vault', 'their-fort', 'raid', 'raid-late', 'stop', 'siege', 'city'].includes(state);
  const mirror = P.siteMirror.map((m, i) => (P.sites[i] === 19 && state === 'city' ? { ...m, state: 5 } : P.sites[i] === 19 && state === 'expel' ? { ...m, state: 1, faction: mine, tier: 1 } : P.sites[i] === 26 && state === 'siege-far' ? { ...m, shieldUntilBell: 9999 } : m));
  const road = { faction: mine, raided: false, path: Array(12).fill(0), provinces: [[2, 0]], arriveTs: 0, steps: 7, src: { kind: 1, p: 2, q: 0, at: 3, gen: 0, tile: 7 }, dst: { kind: 2, p: 2, q: 0, at: 0, gen: 1, tile: 41 } };
  const going = (seq, firstBell, n, x = {}) => ({ ...road, ownerTag: me, seq, cargo: [400, 0, 0, 0, 0, 0, 0, 0], runs: [{ p: 2, q: 0, firstBell, n }], ...x });
  const slot = (tag, seq, x) => ({ id: caravanId(tag, seq), faction: mine, firstBell: bell - 2, n: 1, tiles: [40], raidOff: 0, raider: P.entries.find(e => e.state === 1).id, ...x });
  const other = { raid: slot(them, 7, {}), 'raid-late': slot(them, 7, { firstBell: bell - 12 }), stop: slot(them, 7, { raidOff: 0xff }) }[state];
  FS.provinces.set('2,0', { ...keep.env, province: over(P, { siteMirror: mirror, resolvedNext: state === 'siege-far' ? bell - 5 : bell + (state === 'stop' ? 1 : 0), entries: P.entries.map(e => (e.state === 1 && here ? { ...e, tile: at } : e)), caravans: other ? [other] : [], structures: [], forts: [{ tile: 41, state: 1, troops: big(1_234_000), pend: 0 }, ...(state === 'their-fort' ? [{ tile: 40, state: 1, troops: big(500_000), pend: 0 }] : [])] }) });
  const vault = (tile, x = {}) => ({ p: 2, q: 0, tile, ownerTag: me, ownerCitizen: 'x', faction: mine, gen: 1, cap: 40_000, stores: [39_999, 29_999, 19_999, 9_999, 0, 8_888, 0, 0], ...x }), theirs = { ownerTag: them, faction: 2 };
  const built = (kind, tile, x = {}) => ({ kind, p: 2, q: 0, tile, ownerTag: me, ownerCitizen: 'x', faction: mine, sent: 1_200, ...x });
  const rich = ['full', 'plan-dst', 'plan-src', 'plan-fort', 'stale', 'vote'].includes(state), wantFort = rich || state === 'own-fort';
  const vaults = state === 'own-vault' || rich ? [vault(40), vault(42, { stores: null }), vault(44, { stores: Array(8).fill(0) }), vault(45, theirs)] : state === 'their-vault' ? [vault(40, theirs)] : state === 'off' ? [vault(40)] : [];
  const structures = [...(wantFort ? [built(3, state === 'own-fort' ? 40 : 41), built(1, 50), built(2, 51)] : []), ...(state === 'their-fort' ? [built(3, 40, theirs)] : [])];
  if (state === 'own-fort') FS.provinces.get('2,0').province.forts[0].tile = 40;
  const ask = (s, kind, x = {}) => ({ slot: s, id: 10 + s, faction: mine, kind, targetFaction: 2, value: 2, state: 'open', yes: 12, no: 3, closeBell: bell + 90, proposerTag: them, ...x });
  const proposals = nation ? [ask(0, 'stance'), ask(1, 'expel', { closeBell: bell - 1 }), ask(2, 'readmit', { id: 12 }), ...(state === 'full' ? [ask(3, 'stance', { value: 1 })] : []), ask(4, 'stance', { state: 'passed' }), ask(5, 'expel', { state: 'failed' })] : [];
  if (state === 'out') { proposals.length = 0; proposals.push(ask(0, 'stance', { state: 'passed', value: 0 })); }
  const s1 = FS.s1, unread = state === 'unread', bad = state === 'stale';
  globalThis.__s1 ??= { ...s1 };
  Object.assign(s1, { read: bad ? { caravans: 'failed', structures: 'missingKept', nations: 'failed' } : unread ? { caravans: 'failed', structures: 'failed' } : { caravans: 'ok', structures: 'ok', nations: 'ok' },
    caravans: unread ? null : { v: 1, vaults, moving: [...(rich ? [going(1, bell - 3, 2), going(2, bell, 6), going(3, bell, 6, { raided: true })] : []), ...(other ? [going(7, bell, 6, { ownerTag: them })] : [])] }, structures: unread ? null : { v: 1, structures, sightings: [] },
    nations: unread ? null : { v: 1, stances: Array.from({ length: 6 }, () => [0, 1, 2, 0, 1, 2]), proposals, expelled: state === 'out' ? [{ faction: mine, since: -900, tag: '5', holdings: [{ p: 2, q: 0, site: 1 }] }, { faction: mine, since: bell - 9, tag: '6', holdings: [{ p: 2, q: 0, site: 2 }] }, { faction: mine, since: 3, tag: '7', holdings: [] }] : [], domesticRaids: [] } });
  FS.s1Reread = bad ? { state: 'failed' } : null;
  Object.defineProperty(FS, 'localPlay', { value: state === 'off' ? {} : keep.localPlay, configurable: true, writable: true, enumerable: true });
  FS.custody = state === 'stop' ? { on: true } : undefined;
  const pin = FS.pin, role = state.startsWith('plan-') ? state.slice(5) : null;
  FS.s1Plan = role && { id: 1, role: role === 'lost' ? 'dst' : role, p: 2, q: 0, tile: { dst: 45, src: 40, fort: 41, lost: 60 }[role], world: `${pin.gen ?? 0}|${pin.cluster ?? ''}|${pin.programId}|${pin.addresses.season}`, viewer: FS.resident?.asset ?? FS.wallet?.address ?? null };
  const tile = ['build', 'poor', 'camp', 'own-vault', 'own-fort', 'their-vault', 'their-fort', 'raid', 'raid-late', 'stop', 'siege', 'siege-far', 'city', 'expel'].includes(state);
  if (tile) { FS.tab = 'map'; FS.selected = { kind: 'tile', p: 2, q: 0, idx: at }; FS.inspectOpen = true; } else { FS.inspectOpen = false; FS.selected = null; FS.tab = 'holding'; }
  invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  for (const d of document.querySelectorAll('#panel-body details')) d.open = true;
  await new Promise(ok => requestAnimationFrame(ok));
}
/** What is wrong with S1's part of the sheet (`sel`) as drawn. */
function measure([sel, min]) {
  const box = document.getElementById('panel-body'), root = box.querySelector(sel), B = box.getBoundingClientRect(), out = [], broken = [];
  const say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60), where = e => e.closest('[class^="s1-"], form, .fold, section')?.className || '-';
  const shown = e => e.checkVisibility() && !e.closest('.visually-hidden') && e.getClientRects().length;
  const nodes = []; { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && !n.parentElement.closest('select') && shown(n.parentElement)) nodes.push(n); }
  const rects = (n, a, b) => { const g = document.createRange(); if (a === undefined) g.selectNodeContents(n); else { g.setStart(n, a); g.setEnd(n, b); } return [...g.getClientRects()].filter(r => r.width > 1); };
  const add = (e, t) => out.push(`[${where(e)}] ${t}`);
  if (box.scrollWidth > box.clientWidth + 1) out.push(`scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  for (const [r, n] of words) if (r.left < B.left - .5 || r.right > B.right + .5) add(n.parentElement, `out of the box: ${say(n.data)}`);
  words.forEach(([a, n], i) => { for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 6) add(n.parentElement, `words over words: ${say(n.data)} / ${say(m.data)}`); });
  const all = [...root.querySelectorAll('*')].filter(shown), cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  for (const e of all) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') add(e, `cut: ${say(e.textContent)}`);
  const keys = all.filter(e => e.matches('button, summary, select, a[href], input'));
  for (const k of keys) {
    const r = k.getBoundingClientRect(), on = b => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 2, name = say(k.getAttribute('aria-label') || k.textContent || k.name);
    if (r.width < min - .5 || r.height < min - .5) add(k, `a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    for (const [b, n] of words) if (!k.contains(n.parentElement) && on(b)) add(k, `${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && !o.contains(k) && !k.contains(o) && on(o.getBoundingClientRect())) add(k, `${name} over a key: ${say(o.textContent)}`);
    // a list shows its chosen place on one line: what is wider than the field is cut there, and a phone has no other way to read it
    if (k.matches('select')) { const s = getComputedStyle(k); cv.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; const room = k.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - (s.appearance === 'none' ? 0 : 16); for (const o of k.options) { const w = cv.measureText(say(o.text) && o.text.replace(/\s+/g, ' ').trim()).width; if (w > room + 1) add(k, `a choice cut in the field, ${Math.round(w)} > ${Math.round(room)}: ${o.text}`); } }
  }
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const s of seg.segment(n.data)) if (s.isWordLike && s.segment.length > 1 && !(s.segment === 'という' && n.data.startsWith('という意味', s.index)) && new Set(rects(n, s.index, s.index + s.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`[${where(n.parentElement)}] ${s.segment} in ${say(n.data.slice(Math.max(0, s.index - 12)))}`);
  for (const e of all.filter(x => x.matches('.blocked'))) if (e.getClientRects().length > 1) add(e, `a frame in ${e.getClientRects().length} pieces: ${say(e.textContent)}`);
  for (const ic of all.filter(e => e.matches('.ic') && e.parentElement.matches('li, p, span, .fold-sum'))) { const t = nodes.find(n => ic.parentElement.contains(n) && ic.compareDocumentPosition(n) & 4), a = ic.getBoundingClientRect(), b = t && rects(t)[0]; if (b && b.top >= a.bottom - 1) add(ic, `a picture alone above: ${say(t.data)}`); }
  for (const e of all.filter(x => x.matches('p, li, button, summary, input, select, h3, h4'))) {
    e.scrollIntoView({ block: 'center' });
    const q = e.getBoundingClientRect(), at = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (!e.contains(at) && !at?.contains(e)) add(e, `under ${at?.id || at?.className || at?.tagName}: ${say(e.textContent)}`);
  }
  // the words against the paper they lie on (WCAG 1.4.3); a key that is off is let through
  const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const mix = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])), lum = c => c.slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
  for (const n of nodes) { const e = n.parentElement; if (e.closest(':disabled')) continue;
    const under = []; for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x), c = rgba(s.backgroundColor), g = [...s.backgroundImage.matchAll(/rgba?\([^)]*\)/g)].map(k => rgba(k[0])).filter(k => k[3] > .9); if (g.length) { under.push([...g.sort((a, b) => lum(a) - lum(b))[0].slice(0, 3), 1]); break; } if (c[3]) under.push(c); if (c[3] === 1) break; }
    const bg = under.reverse().reduce((b, c) => mix(c, b), [255, 255, 255]), s = getComputedStyle(e), [a, b] = [lum(mix(rgba(s.color), bg)), lum(bg)].sort((x, y) => y - x), k = (a + .05) / (b + .05), px = parseFloat(s.fontSize);
    if (k < (px >= 24 || (px >= 18.6 && Number(s.fontWeight) >= 700) ? 3 : 4.5)) add(e, `faint, ${k.toFixed(2)}: ${say(n.data)}`);
    if (px < 11) add(e, `small, ${px} px: ${say(n.data)}`); }
  box.scrollTop = 0;
  return { out: [...new Set(out)], broken: [...new Set(broken)], keys: keys.length, text: root.innerText };
}

describe('what S1 adds to the village and the tile', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}`, { timeout: 240_000 }, async () => {
  const phone = min === 44, port = Number(new URL(srv.url).port), ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet);
    const page = await ctx.newPage(), errors = [], log = {}; page.on('pageerror', e => errors.push(String(e)));
    if (process.env.SCREEN_FILE) await page.route('**/frontier/screens/s1.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.SCREEN_FILE) }));
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`);
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    await page.locator('[data-tab="holding"]:visible').first().click();
    await page.locator('#hp-trade').waitFor({ state: 'attached', timeout: 20_000 });
    // (while the states are looked at, the page's own next reads wait: they would draw the world's records over the state. The
    //  banner that this world shows after a minute, "the view is behind", is another check's: banners-room)
    await page.route(u => /^\/(h|gw)\//.test(u.pathname), () => {}); await page.waitForTimeout(300);
    await page.evaluate(() => { const x = new CSSStyleSheet(); x.replaceSync('#stale-banner { display: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; });
    for (const [states, root] of [[VILLAGE, '#hp-trade'], [TILE, '.s1-tile']]) for (const [state, sign] of Object.entries(states)) {
      await page.evaluate(put, state);
      if (phone) for (let i = 0; i < 3 && (await page.locator('#panel').getAttribute('data-sheet')) !== 'full'; i++) { await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(400); }
      let m = null;
      for (let i = 0; i < 5 && !m; i++) { await page.evaluate(put, state); if (await page.locator(`#panel ${sign}`).count()) m = await page.evaluate(measure, [root, min]).catch(() => null); if (m && !await page.locator(`#panel ${sign}`).count()) m = null; }
      if (!m) { log[state] = 'NOT ON THE SCREEN'; continue; }
      log[state] = m;
      if (SHOTS && (process.env.SHOT_STATES ?? 'full,vote,plan-dst,stale,build,poor,siege-far,raid').split(',').includes(state)) {
        await page.evaluate(put, state); const tall = await page.locator(`#panel ${root}`).evaluate(e => e.getBoundingClientRect().height), step = height * .7;
        for (let i = 0; i * step < tall && i < 5; i++) { await page.evaluate(put, state); await page.evaluate(([q, y]) => { const b = document.getElementById('panel-body'); b.scrollTo({ top: 0, behavior: 'instant' }); b.scrollTo({ top: b.querySelector(q).getBoundingClientRect().top - b.getBoundingClientRect().top + y, behavior: 'instant' }); }, [root, i * step]); await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${state}-${i}.png` }); }
      }
    }
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify(log, null, 1));
    assert.deepEqual(Object.entries(log).flatMap(([k, m]) => (m.out ? [...m.out, ...(lang === 'ja' ? m.broken : [])] : [m]).map(x => `${k}: ${x}`)), []);
    // (「ウォレットで署名して送ります」 of a caravan to another player: older words, left for the owner; the one line let through)
    for (const [k, m] of Object.entries(log)) assert.doesNotMatch(m.text.replace(/ゲーム内の鍵ではなくウォレットで署名して送ります|is signed with your wallet, not the in-game key/g, ''), /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, k);
    // another start: its stores are in the list, and the amounts are bounded by them; a fold closes on a press
    await page.evaluate(put, 'full');
    const src = page.locator('#hp-trade select[name="src"]'), food = page.locator('#hp-trade input[name="c0"]');
    await src.selectOption('0'); const village = await food.getAttribute('max');
    await src.selectOption('1'); assert.equal(await food.getAttribute('max'), '39999'); assert.notEqual(village, null);
    assert.match(await page.locator('.s1-src-stores li').nth(1).innerText(), /39,999[\s\S]*29,999[\s\S]*19,999[\s\S]*9,999[\s\S]*8,888/);
    await page.evaluate(put, 'bare'); const k = page.locator('[data-fold="s1-nation"] > summary'); await (phone ? k.tap() : k.click());
    assert.equal(await page.locator('[data-fold="s1-nation"]').evaluate(d => d.open), false);
    assert.deepEqual(errors, []);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
