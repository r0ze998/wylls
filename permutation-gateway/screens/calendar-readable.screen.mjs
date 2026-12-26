// The calendar of the player's own timers (hud/calendar.mjs) is readable (p3-calendar-phone-readability, 2026-12-25): the
// real game page on the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no key), at 390 x 844
// and 1440 x 900, in both languages. A player sees it in two places: the part "Calendar (.ics)" of the card "Notifications
// (outside the page)" under "More" (app.mjs notifyMarkup), and the file its key saves, read in a calendar app. Looked at:
// all six kinds of coming time, the demo's words, nothing coming, and each reason why there are no times.
// Measured: nothing is cut, runs out of its box or lies over other words, no word is on two lines, the key is large enough
// and not under anything, words stand out from their ground. Then the key is pressed (a tap on the phone) and the file read:
// the same titles and minutes as the list. Two events of one turn keep their order while the clock goes on. Muted. The card's other parts: screens/notify-readable.screen.mjs.
// One fault stands today, a `todo` below, because its file is held by another open change: Japanese words are cut over two
// lines; the card needs the class `village-read` (people/leaders.css) on its section in app.mjs notifyMarkup.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>
//   TRY=<page file>=<file to serve instead>,…   e.g. app.mjs=/tmp/app.mjs   STRICT=1   the `todo` fails the run
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import { LATEST_UNIX } from './world.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { until } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const TRY = (process.env.TRY ?? '').split(',').filter(Boolean).map(x => x.split('=')), STRICT = process.env.STRICT === '1';
const SHOTS = process.env.SHOTS ?? null, CARD = '#panel-body .notify-card', PART = `${CARD} > h4, ${CARD} > h4 ~ *`;
let srv, browser, port;
before(async () => {
  srv = await startServer({ port: Number(process.env.PORT ?? 0), keyless: true }); srv.stage('holding'); port = Number(new URL(srv.url).port);
  browser = await chromium.launch(muted(NK.launchOptions(port))); if (SHOTS) await mkdir(SHOTS, { recursive: true });
});
after(async () => { await browser?.close(); await srv?.close(); });

function soundOff() {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
}
/** Draw the card with these coming times: 'war' (a host, a march, two keeps), 'land' (upkeep, a march to a keep), none, or why there are none. */
async function draw([what, demo]) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs'), { calendarEvents } = await import('/frontier/hud/calendar.mjs'), { hostsIn } = await import('/frontier/fland.mjs');
  const real = globalThis.__real ??= { chain: FS.chain, clock: FS.clock, provinces: FS.provinces, ownLand: FS.ownLand, bell: FS.nowBell, me: FS.citizen.faction };
  const pin = (k, get) => Object.defineProperty(FS, k, { configurable: true, enumerable: true, get, set: () => {} });
  const said = { accelerated: what === 'paceUnknown', rateKnown: what !== 'paceUnknown', rate: what === 'stopped' ? 0 : 1 };
  const chain = new Proxy(real.chain, { get: (c, k) => (k in said ? said[k] : typeof c[k] === 'function' ? c[k].bind(c) : c[k]) });
  pin('chain', () => chain); pin('clock', () => (what === 'noClock' ? null : real.clock));
  pin('sample', () => (demo ? { demo: true, goal: { kind: 'flag-castles', holdBells: 6, need: 3 } } : null));
  // (the page writes its own fresh reads into the map: the hosts and keeps are laid over them at each read)
  const home = [...real.provinces.values()].find(v => v.province?.entries?.length), b = real.bell;
  // (one host of the player's, resting: the first the calendar itself would find)
  const mine = v => { for (const h of FS.holdings ?? []) for (const r of hostsIn(v.province, h, b)) if (r.state === 1 && !r.inTransit && !r.pending) return String(r.id); return null; };
  const one = v => { const id = what === 'war' ? mine(v) : null; return { ...v, province: { ...v.province, entries: id === null ? [] : v.province.entries.filter(e => String(e.id) === id).map(e => ({ ...e, readyBell: b + 7 })) } }; };
  const keep = (p, q, holder, contender) => ({ ...home, province: { ...home.province, p, q, entries: [], layoutVersion: 2, resolvedNext: b + 1, keep: { tile: 30, holder, troops: 900, flags: 0, consolidatedUntilBell: 0, contender, progress: 0, required: 72 } } });
  const other = (real.me + 1) % 6, extra = what === 'war' ? [keep(-103, 104, other, real.me), keep(-104, 103, real.me, other)] : [];
  const maps = new Proxy(real.provinces, { get: (m, k) => (k === 'values' ? () => [...[...m.values()].map(one), ...extra].values() : typeof m[k] === 'function' ? m[k].bind(m) : Reflect.get(m, k, m)) });
  pin('provinces', () => maps);
  const marches = ['war', 'land'].includes(what) ? [{ entry: { host: '77', arriveBell: b + 30 }, dest: { p: -103, q: 104 }, facts: { pipeline: 'sealed' } }] : [];
  pin('marches', () => marches);
  const land = what === 'land' ? { ...real.ownLand, player: { ...real.ownLand?.player, tiles: 12, unpaid: true, unpaidSince: b } } : what === 'war' ? null : real.ownLand;
  pin('ownLand', () => land);
  invalidate('panel');
  await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  return calendarEvents(FS).map(e => ({ kind: e.kind, startMs: e.startMs, title: e.title }));
}
/** What is wrong with the calendar's part of the card as drawn, and its words with their ink. */
function measure([sel, card, min, end]) {
  const out = [], broken = [], roots = [...document.querySelectorAll(sel)], body = document.getElementById('panel-body'), C = document.querySelector(card).getBoundingClientRect();
  const say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60), nodes = [], boxes = [];
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  for (const r of roots) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && n.parentElement.checkVisibility()) nodes.push(n); }
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) out.push('the page is wider than the screen');
  if (body.scrollWidth > body.clientWidth + 1) out.push(`the sheet scrolls sideways: ${body.scrollWidth} > ${body.clientWidth}`);
  for (const e of roots.flatMap(r => [r, ...r.querySelectorAll('*')])) if (e.clientWidth && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 3) && getComputedStyle(e).overflow !== 'visible') out.push(`cut: ${say(e.textContent)}`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    if (a.left < C.left - .5 || a.right > C.right + .5) out.push(`out of the card: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${w.segment} in ${say(n.data.slice(Math.max(0, w.index - 14)))}`);
  const key = document.querySelector(`${card} [data-act="ics-download"]`), k = key.getBoundingClientRect();
  if (k.width < min - .5 || k.height < min - .5) out.push(`a key of ${Math.round(k.width)} x ${Math.round(k.height)}`);
  for (const n of nodes) {
    const e = n.parentElement; e.scrollIntoView({ block: 'center', behavior: 'instant' });
    const q = rects(n)[0], hit = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (!e.contains(hit)) out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(n.data)}`);
  }
  // the start or the end of the part in sight: what shows of it is what the picture is read for
  if (end) roots.at(-1).scrollIntoView({ block: 'end', behavior: 'instant' }); else roots[0].scrollIntoView({ block: 'start', behavior: 'instant' });
  for (const n of nodes) if (!n.parentElement.closest(':disabled')) for (const r of rects(n)) if ([r.top + 1, r.bottom - 1].every(y => n.parentElement.contains(document.elementFromPoint((r.left + r.right) / 2, y)))) boxes.push({ t: say(n.data), x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(n.parentElement).color });
  return { out: [...new Set(out)], broken: [...new Set(broken)], key: [Math.round(k.width), Math.round(k.height)], boxes, unseen: nodes.filter(n => !n.parentElement.closest(':disabled') && !boxes.some(b => b.t === say(n.data))).map(n => say(n.data)), rows: [...document.querySelectorAll(`${card} .notify-ics li`)].map(l => l.innerText), text: roots.map(r => r.innerText).join('\n') };
}
/** Each word's contrast against the ground in the picture. */
const contrast = (page, png, boxes, scale) => page.evaluate(async ([b64, bs, k]) => {
  const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
  const g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); g.drawImage(bmp, 0, 0);
  const lum = ([r, gr, b]) => { const f = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f(r) + .7152 * f(gr) + .0722 * f(b); };
  return bs.map(b => {
    const ink = lum(b.color.match(/[\d.]+/g).slice(0, 3).map(Number)), d = g.getImageData(Math.round(b.x * k), Math.round(b.y * k), Math.max(1, Math.round(b.w * k)), Math.max(1, Math.round(b.h * k))).data, ls = [];
    for (let i = 0; i < d.length; i += 4) ls.push(lum([d[i], d[i + 1], d[i + 2]]));
    ls.sort((p, q) => Math.abs(q - ink) - Math.abs(p - ink)); const bg = ls[Math.floor(ls.length / 4)];   // the ground: the pixels far from the ink
    return { t: b.t, ratio: +((Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05)).toFixed(2) };
  });
}, [png.toString('base64'), boxes, scale]);
const unescape = s => s.replace(/\\n/g, '\n').replace(/\\([,;\\])/g, '$1');
/** The minute of a time as the list writes it (the page runs in UTC here). */
const minute = (ms, lang) => new Date(ms).toLocaleString(lang, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }).replace(/\s+/g, ' ');

describe('the calendar of the player\'s own timers', { concurrency: 4 }, () => { for (const lang of ['ja', 'en']) for (const name of ['phone', 'desktop']) test(`${name}, ${lang}`, { timeout: 180_000 }, async t => {
  const phone = name === 'phone', [width, height, min, scale] = phone ? [390, 844, 44, 2] : [1440, 900, 24, 1];
  const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(soundOff); ctx.setDefaultTimeout(15_000);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], posts = [], log = {}, faults = [], broken = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    for (const [f, by] of TRY) await page.route(u => u.pathname === `/frontier/${f}`, async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(by) }));
    // (the clock stands: a list drawn a little later than its times were asked for was a minute off, now and then)
    await page.clock.setFixedTime(new Date(LATEST_UNIX * 1000 + 500));
    await page.bringToFront();
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 60_000 });
    await until(page, async () => { const { FS } = await import('/frontier/fstate.mjs'); return document.body.dataset.stage !== 'loading' && FS.mode === 'play' && FS.holdings?.length && [...FS.provinces?.values() ?? []].some(v => v.province?.p === FS.holdings[0].p && v.province.q === FS.holdings[0].q && v.province.entries.length) && Number.isInteger(FS.nowBell); }, null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    await page.locator('[data-tab="more"]:visible').first().click(); await page.locator(CARD).waitFor({ state: 'attached' });
    const look = async (label, evs) => {
      await page.waitForFunction(([q, n]) => document.querySelectorAll(`${q} .notify-ics li`).length === n, [CARD, Math.min(5, evs.length)]);
      await page.waitForTimeout(120);
      const read = async end => {
        const m = await page.evaluate(measure, [PART, CARD, min, end]), png = await page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${label}${end ? '' : '-top'}.png` } : {});
        return { ...m, contrast: await contrast(blank, png, m.boxes, scale) };
      };
      const top = await read(false), m = await read(true); m.contrast.push(...top.contrast); log[label] = m;
      if (!label.startsWith('half')) for (const x of m.unseen) if (top.unseen.includes(x)) faults.push(`${label}: never in sight: ${x}`);
      for (const x of m.out) faults.push(`${label}: ${x}`);
      for (const x of m.broken) broken.push(`${label}: ${x}`);
      for (const c of m.contrast) if (c.ratio < 4.5) faults.push(`${label}: contrast ${c.ratio}: ${c.t}`);
      assert.deepEqual(m.rows.map(r => r.replace(/\s+/g, ' ')), evs.slice(0, 5).map(e => `${minute(e.startMs, lang)} · ${e.title[lang]}`), `${label}: the list`);
    };
    const seen = new Set(), sheet = () => page.locator('#panel').getAttribute('data-sheet');
    for (const size of phone ? ['half', 'full'] : ['open']) {
      if (phone) for (let i = 0; i < 5 && await sheet() !== size; i++) { await page.locator('[data-sheet-handle]').click(); await page.waitForTimeout(400); }
      if (phone) assert.equal(await sheet(), size);
      for (const [what, demo] of size === 'half' ? [['war'], ['land'], ['none']] : [['war'], ['war', true], ['land'], ['none'], ['none', true], ['stopped'], ['paceUnknown'], ['noClock']]) {
        const evs = await page.evaluate(draw, [what, demo ?? false]); evs.forEach(e => seen.add(e.kind));
        await look(`${size}-${what}${demo ? '-demo' : ''}`, evs);
        assert.equal(await page.locator(`${CARD} [data-act="ics-download"]`).isDisabled(), !evs.length);
      }
    }
    assert.equal(seen.size, 6, [...seen].join());
    const evs = await page.evaluate(draw, ['war', false]), key = page.locator(`${CARD} [data-act="ics-download"]`);
    // two events of one turn keep their order while the clock goes on: it ticks a millisecond at every reading here (left to the
    // machine, the two keeps changed places in one drawing of fifty, and on a fast one in none)
    log.orders = await page.evaluate(async () => {
      const { FS } = await import('/frontier/fstate.mjs'), { calendarEvents } = await import('/frontier/hud/calendar.mjs'), t0 = FS.chain.now(), over = (o, k, v) => new Proxy(o, { get: (x, p) => (p === k ? v : x[p]) });
      return [0, .001].map(tick => { let n = 0; return calendarEvents(over(FS, 'chain', over(FS.chain, 'now', () => t0 + tick * n++))).map(e => e.kind).join(); });
    });
    // the key: the file holds the list's titles (both languages) at the list's minutes, and the card says so
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), phone ? key.tap() : key.click()]);
    assert.match(file.suggestedFilename(), /^wylls-timers-\d{8}-\d{4}\.ics$/);
    const raw = await readFile(await file.path(), 'utf8'), lines = raw.replace(/\r\n /g, '').split('\r\n'), of = k => lines.filter(l => l.startsWith(`${k}:`)).map(l => unescape(l.slice(k.length + 1)));
    const [a, b] = lang === 'en' ? ['en', 'ja'] : ['ja', 'en'];
    assert.deepEqual(of('SUMMARY'), evs.map(e => `${e.title[a]} / ${e.title[b]}`));
    assert.deepEqual(of('DTSTART').map(s => minute(Date.parse(s.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, '$1-$2-$3T$4:$5:$6Z')), lang)), evs.map(e => minute(e.startMs, lang)));
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.ics`, raw);
    await page.locator(`${CARD} .actions .hint`).waitFor(); await look(phone ? 'full-saved' : 'saved', evs);
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ faults, broken, log }, null, 1));
    if (log.orders[0] !== log.orders[1]) faults.push(`the rows change places while the clock goes on: ${log.orders.join(' → ')}`);
    assert.deepEqual(faults, []);
    await t.test('no word is on two lines', lang === 'ja' && !STRICT ? { todo: 'app.mjs notifyMarkup: the class village-read' } : {}, () => assert.deepEqual(broken, []));
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
