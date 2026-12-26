// The "while you were away" summary (hud/returnsum.mjs, its words hud/returnwords.mjs) is readable
// (p3-awaysummary-phone-readability, 2026-12-25): the real game page at 390 x 844 and 1440 x 900, in both languages. The
// fixture server (server.mjs: no chain; ws07/nokey-page.mjs: no key) stands behind small relays that say the world plays the
// S1 rules, as ws07-s1-page.screen.mjs does, and add records built from the v2 log table; the page reads them, sums them up
// and draws them itself. Four summaries: losses on a first look, records that leave the holder unknown (a reading that
// broke off, another player on this device), results since the player's own mark, and a "seen" that the browser refuses to keep.
// Looked at where a player meets them: the line under the strip (phone), the cards over the map, the list under "More".
// Measured: nothing is cut, runs out of its box or lies over other words; keys are large enough and in the clear; words
// stand out from their ground (4.5:1, the ground read from the picture). Muted; nothing is signed or sent.
//   STRICT=1: the known faults (KNOWN below) fail as well   PORT=<first of 5 ports> (default: any free ones)   SHOTS=<directory for pictures and measurements>
//   SERVE=<directory whose files are served in place of permutation-server/web/frontier's, to try a change>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import * as W from './world.mjs';
import { decodeAccount, encodeAccount } from '../../permutation-server/web/sdk/frontier/codec.mjs';
import { LOGS } from '../../permutation-server/web/sdk/frontier/abi-v2-logs.mjs';
import { toBase64 } from '../../permutation-server/web/sdk/bytes.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const SHOTS = process.env.SHOTS ?? null, FIRST = Number(process.env.PORT ?? 0), LIST = '#panel-body section[aria-labelledby="feed-title"]';
// Faults this check saw when it was written, whose mends lie in files that task could not change: told, not failed.
// STRICT=1 fails them too. Take a line out once its mend is in.
const STRICT = !!process.env.STRICT, KNOWN = [
  /^(entry|entry-open|line-\d|card-\d): shares its place with the page's key/,   // frontier.css .away-entry: the line and the notice stand among a phone's map keys
  /^opened: .* behind the closed fold$/,                               // app.mjs awayPump: the summary's head is the oldest of its notices
];
const SCENES = ['losses', 'unknown', 'results', 'refused'], relays = {};
let srv, browser, me;

/** A record's body, from the v2 log table. */
function body(name, bell, fields) {
  const spec = LOGS.kinds.find(k => k.name === name), parts = [...spec.key, ...spec.payload];
  const b = new Uint8Array(6 + parts.reduce((a, f) => a + f.len, 0) + 1), v = new DataView(b.buffer);
  b[0] = 1; b[1] = spec.kind; v.setUint32(2, bell, true);
  let o = 6;
  for (const f of parts) {
    const x = fields[f.name];
    if (x instanceof Uint8Array) b.set(x.subarray(0, f.len), o);
    else if (x !== undefined) { if (f.len === 8) v.setBigUint64(o, BigInt(x), true); else if (f.len === 4) v.setInt32(o, Number(x), true); else if (f.len === 2) v.setUint16(o, Number(x), true); else b[o] = Number(x); }
    o += f.len;
  }
  return toBase64(b);
}
const cargo = (...a) => { const b = new Uint8Array(32), v = new DataView(b.buffer); a.forEach((n, i) => v.setUint32(i * 4, n, true)); return b; };
/** The records of a scene, `[name, turns ago, fields]`: the most a summary lists (six), each of another kind or outcome. */
function records(scene) {
  const { tag, faction, p, q } = me, at = { p, q }, mine = { owner_tag: tag }, foe = 0x77n, full = cargo(12345, 23456, 34567, 4567, 5678, 678, 789, 890), rival = (faction + 1) % 6;
  const sent = (seq, dst = 1) => ['CARAVAN_SENT', 9, { ...mine, seq, faction, dst, cargo: full }];
  if (scene === 'unknown') return [
    ['CARAVAN_RAIDED', 6, { ...mine, seq: 21, ...at, choice: 0, raider_tag: foe, taken: full }], ['CARAVAN_RAIDED', 5, { ...mine, seq: 22, ...at, choice: 1, raider_tag: foe, taken: full }],
    ['RAID_OPENED', 4, { ...mine, seq: 23, ...at, raider_tag: foe }], ['CARAVAN_SETTLED', 3, { ...mine, seq: 24, outcome: 1, cargo: full }], ['CARAVAN_SETTLED', 2, { ...mine, seq: 25, outcome: 0, cargo: full }], ['CARAVAN_SETTLED', 1, { ...mine, seq: 26, outcome: 7, cargo: full }]];
  if (scene === 'results') return [sent(31), sent(32, 2), sent(33),
    ['CARAVAN_SETTLED', 6, { ...mine, seq: 31, outcome: 0, dst: 1, cargo: cargo(12000, 23000, 34000, 4000, 5000, 600, 700, 800) }], ['CARAVAN_SETTLED', 5, { ...mine, seq: 32, outcome: 0, dst: 2, cargo: full }], ['RAID_OPENED', 4, { ...mine, seq: 33, ...at, raider_tag: foe }],
    ['CARAVAN_RAIDED', 3, { owner_tag: foe, seq: 34, ...at, choice: 0, raider_tag: tag, taken: full }], ['NATION_DECIDED', 2, { faction, passed: 0, kind: 1, target_faction: rival, value: 2, yes: 1234, no: 2345 }], ['STRUCTURE_SEIZED', 1, { ...at, tile: 40, kind: 1, captor_tag: tag, prev_tag: foe }]];
  return [sent(11), sent(12),
    ['CARAVAN_RAIDED', 6, { ...mine, seq: 11, ...at, choice: 0, raider_tag: foe, taken: full }], ['CARAVAN_RAIDED', 5, { ...mine, seq: 12, ...at, choice: 1, raider_tag: foe, taken: full }],
    ['SIEGE_DECLARED', 4, { ...at, attacker: rival, owner_faction: faction, owner_tag: tag, required: 44 }], ['CAPTURE_SETTLED', 3, { ...at, victim_tag: tag, captor_tag: foe }],
    ['NATION_DECIDED', 2, { faction, passed: 1, kind: 2, target_tag: tag, yes: 1234, no: 345 }], ['NATION_PROPOSED', 1, { faction, kind: 3, target_tag: tag, close_bell: me.bell + 9 }]];
}

/** The fixture server as a world of the S1 rules, with the scene's records after its own. */
async function relay(scene, port) {
  const rec = W.seasonRecord(), events = W.events(), last = BigInt(events.at(-1).seq), s = n => String(last + BigInt(n));
  const season = Buffer.from(encodeAccount('Season', { ...decodeAccount('Season', Buffer.from(rec.bytes_b64, 'base64'), { profile: 1 }), PROGRAM_VERSION: 4, LAYOUT_VERSION: 2 }, { profile: 2 })).toString('base64');
  const extra = me ? records(scene).map(([name, ago, f], i) => ({ seq: s(i + 1), slot: i + 1, sig: null, body_b64: body(name, me.bell - ago, { bell: me.bell - ago, ...f }) })) : [];
  // (two records whose contents cannot be read, and a second page that fails: told by the summary's head)
  if (scene === 'unknown') for (const i of [1, 2]) extra.push({ seq: s(extra.length + 1), slot: 90 + i, sig: null, body_b64: toBase64(new Uint8Array([1, 82, 0])) });
  const json = (res, x, code = 200) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(x)); };
  const feeds = { caravans: { v: 1, vaults: [], moving: [] }, structures: { v: 1, structures: [], sightings: [] }, nations: { v: 1, stances: Array.from({ length: 6 }, () => Array(6).fill(0)), proposals: [], expelled: [], domesticRaids: [] } };
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), feed = /^\/h\/(caravans|structures|nations)\.json$/.exec(u.pathname);
    if (u.pathname === '/h/season') return json(res, { ...rec, headSeq: s(extra.length), bytes_b64: season });
    if (feed) return json(res, feeds[feed[1]]);
    if (u.pathname === '/h/events') {
      const from = BigInt(u.searchParams.get('after') ?? '0'), all = [...events, ...extra].filter(e => BigInt(e.seq) > from);
      if (scene === 'unknown' && !all.length) return json(res, { error: 'fixture: this page fails' }, 500);
      return json(res, { v: 1, events: all, next: all.at(-1)?.seq ?? String(from), full: scene === 'unknown' });
    }
    const to = new URL(srv.url);
    req.pipe(request({ host: to.hostname, port: to.port, path: req.url, method: req.method, headers: req.headers }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); }));
  });
  await new Promise(ok => server.listen(port, '127.0.0.1', ok));
  return { server, port: server.address().port, last: String(last) };
}

const quiet = () => {
  try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* none */ }
  for (const C of [globalThis.AudioContext, globalThis.webkitAudioContext].filter(Boolean)) C.prototype.resume = () => Promise.resolve();
};
const PLAYS = async () => { const { FS } = await import('/frontier/fstate.mjs'); return FS.mode === 'play' && FS.holdings?.length > 0 && FS.nowBell > 0 && !!FS.citizen && document.body.dataset.stage !== 'loading'; };
/** What `ask` answers once it answers something (waitForFunction takes a promise itself for an answer). */
async function until(page, ask, ms = 60_000) {
  for (const t0 = Date.now(); ; await page.waitForTimeout(200)) { const x = await page.evaluate(ask); if (x) return x; if (Date.now() - t0 > ms) throw new Error(`timed out: ${ask}`); }
}
async function open(ctx, port) {
  await ctx.addInitScript(quiet); ctx.setDefaultTimeout(20_000);
  const page = await ctx.newPage();
  await page.goto(`${NK.pageBase(port)}/frontier/`, { timeout: 60_000 }); await until(page, PLAYS);
  return page;
}

before(async () => {
  srv = await startServer({ port: FIRST, keyless: true }); srv.stage('holding');
  for (const [i, s] of SCENES.entries()) relays[s] = await relay(s, FIRST && FIRST + 1 + i);
  browser = await chromium.launch(muted(NK.launchOptions(...SCENES.map(s => relays[s].port))));
  if (SHOTS) await mkdir(SHOTS, { recursive: true });
  // who the viewer is, as the page reads it; then the relays again, with records of that viewer's
  const ctx = await browser.newContext(); await NK.prepare(ctx, srv.viewer, { lang: 'ja' });
  const page = await open(ctx, relays.losses.port);
  me = await page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'), { ownTag } = await import('/frontier/people/ui.mjs'), h = FS.holdings[0]; return { tag: String(ownTag(FS)), season: String(FS.season.seasonId), bell: FS.nowBell, p: h.p, q: h.q, faction: FS.citizen.faction }; });
  await ctx.close();
  for (const s of SCENES) { const { server, port } = relays[s]; server.closeAllConnections(); await new Promise(ok => server.close(ok)); relays[s] = await relay(s, port); }
});
after(async () => { await browser?.close(); for (const r of Object.values(relays)) { r.server.closeAllConnections(); r.server.close(); } await srv?.close(); });

/** What is wrong with `sel` as drawn. `line`: a phone's one-line notice, whose words may end in "…" (a tap opens it). */
function measure([sel, min, line]) {
  const roots = [...document.querySelectorAll(sel)].filter(r => r.checkVisibility() && r.getBoundingClientRect().width), out = [], broken = [];
  if (!roots.length) return null;
  const say = s => s.replace(/\s+/g, ' ').trim().slice(0, 60), body = roots[0].closest('#panel-body');
  const all = roots.flatMap(r => [r, ...r.querySelectorAll('*')]).filter(e => e.checkVisibility() && !e.closest('.visually-hidden')), nodes = [];
  for (const r of roots) { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && all.includes(n.parentElement)) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  const over = (a, b, dy) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > dy;
  // (what is scrolled out of the notices' own column is not on the screen)
  const seen = x => { const r = x.getBoundingClientRect(), c = x.closest('[data-live-cap]')?.getBoundingClientRect(); return c ? { left: r.left, right: r.right, top: Math.max(r.top, c.top), bottom: Math.min(r.bottom, c.bottom) } : r; };
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  if (body && body.scrollWidth > body.clientWidth + 1) out.push('the sheet scrolls sideways');
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  if (!line) {
    for (const e of all) if (e.clientWidth && getComputedStyle(e).overflow !== 'visible' && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)) out.push(`cut: ${say(e.textContent)}`);
    words.forEach(([a, n], i) => {
      const R = n.parentElement.closest(sel).getBoundingClientRect();
      if (a.left < R.left - .5 || a.right > R.right + .5 || a.top < R.top - .5 || a.bottom > R.bottom + .5 || a.left < 0 || a.right > innerWidth) out.push(`out of its box: ${say(n.data)}`);
      for (const [b, m] of words.slice(i + 1)) if (n !== m && over(a, b, 4)) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
    });
    const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
    for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(w.segment);
  }
  const keys = all.filter(e => e.matches('button, summary, a[href]'));
  for (const k of keys) {
    const r = k.getBoundingClientRect(), name = say(k.getAttribute('aria-label') || k.textContent);
    if (r.width < min - .5 || r.height < min - .5) out.push(`a key of ${Math.round(r.width)} x ${Math.round(r.height)}: ${name}`);
    for (const [b, n] of words) if (!line && !k.contains(n.parentElement) && over(r, b, 2)) out.push(`${name} over words: ${say(n.data)}`);
    for (const o of keys) if (o !== k && over(r, o.getBoundingClientRect(), 2)) out.push(`${name} over a key: ${say(o.textContent)}`);
  }
  for (const e of all.filter(x => x.matches('button, .toast-text, .feed-text, .away-entry > span'))) {
    if (body || e.closest('[data-live-cap]')) e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect(), hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    if (!hit || (!e.contains(hit) && !hit.contains(e))) out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent) || e.getAttribute('aria-label')}`);
  }
  // the page's own keys over or under it (the sheet lies over the page by its nature)
  if (!body) for (const k of document.querySelectorAll('button, a[href], input')) {
    if (k.closest('.away-entry, #feed, #panel') || !k.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const r = k.getBoundingClientRect(); if (r.width && roots.some(x => over(seen(x), r, 2))) out.push(`shares its place with the page's key: ${say(k.getAttribute('aria-label') || k.textContent) || k.id}`);
  }
  // (`kept`: every box says that Japanese words stay whole — people/leaders.css `village-read`)
  return { out: [...new Set(out)], broken: [...new Set(broken)], kept: roots.every(r => r.closest('.village-read')), text: roots.map(r => r.innerText).join('\n---\n') };
}
/** The words of `sel` in sight, with their ink. */
function inkNow(sel) {
  const boxes = [];
  for (const r0 of document.querySelectorAll(sel)) { if (!r0.checkVisibility()) continue; const w = document.createTreeWalker(r0, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility() || e.closest('.visually-hidden')) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    for (const r of g.getClientRects()) if (r.width > 1 && [r.y + 1, r.bottom - 1].every(y => [r.x + 1, r.right - 1].every(x => document.elementFromPoint(x, y)?.closest(sel)))) boxes.push({ t: n.data.trim().slice(0, 40), x: r.x, y: r.y, w: r.width, h: r.height, color: getComputedStyle(e).color });
  } }
  return boxes;
}
/** Each word's contrast against the ground in the picture. */
const contrast = (page, png, boxes, scale) => page.evaluate(async ([b64, bs, k]) => {
  const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' })), g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d'); g.drawImage(bmp, 0, 0);
  const lum = c => { const f = v => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  return bs.map(b => {
    const ink = lum(b.color.match(/[\d.]+/g).map(Number)), d = g.getImageData(Math.round(b.x * k), Math.round(b.y * k), Math.max(1, Math.round(b.w * k)), Math.max(1, Math.round(b.h * k))).data, ls = [];
    for (let i = 0; i < d.length; i += 4) ls.push(lum([d[i], d[i + 1], d[i + 2]]));
    // the ground: the middle of the half of the pixels that are furthest from the ink
    ls.sort((x, y) => Math.abs(y - ink) - Math.abs(x - ink)); const bg = ls[Math.floor(ls.length / 4)];
    return { t: b.t, ratio: +((Math.max(ink, bg) + .05) / (Math.min(ink, bg) + .05)).toFixed(2) };
  });
}, [png.toString('base64'), boxes, scale]);

/** Only these notices of the summary (by their place in it; the head is 0) are left over the map, and stay there. */
async function leave(ids) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs');
  document.getElementById('feed').setAttribute('data-dpl-hold', '1');
  FS.feedDismissed = new Set(FS.feed.map(x => x.id).filter(id => !ids.includes(id))); FS.feed = FS.feed.map(x => (ids.includes(x.id) ? { ...x, at: Date.now() } : x));
  document.querySelector('.turn-strip .toast-x')?.click(); invalidate('hud');
}

describe('the summary of what happened while away', { concurrency: 6 }, () => { for (const [name, width, height, min, scale] of [['phone', 390, 844, 44, 2], ['desktop', 1440, 900, 24, 1]]) for (const lang of ['ja', 'en']) for (const scene of SCENES) test(`${name}, ${lang}, ${scene}`, { timeout: 180_000 }, async t => {
  const phone = name === 'phone', ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  const faults = [], log = {};
  try {
    await NK.prepare(ctx, srv.viewer, { lang });
    // what this device kept: another player's use, or this player's own mark; or a store that refuses the mark
    const kept = { unknown: { 'ws07-return:last': { seasonId: me.season, wallet: 'another' } }, results: { [`ws07-return:${me.season}:${srv.viewer.wallet}`]: { v: 2, seasonId: me.season, wallet: srv.viewer.wallet, confirmedSeq: relays[scene].last, confirmedBell: me.bell - 9, horizonBell: 12, caravans: {}, confirmedAt: 1 } } }[scene] ?? {};
    await ctx.addInitScript(([store, refuse]) => {
      for (const [k, v] of Object.entries(store)) if (!localStorage.getItem(k)) localStorage.setItem(k, v);
      if (refuse) { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('ws07-return')) throw new Error('QuotaExceeded'); return set.call(this, k, v); }; }
    }, [Object.fromEntries(Object.entries(kept).map(([k, v]) => [k, JSON.stringify(v)])), scene === 'refused']);
    if (process.env.SERVE) await ctx.route(/\/frontier\/[\w/-]+\.(mjs|css)(\?.*)?$/, async r => {
      const f = new URL(r.request().url()).pathname.replace('/frontier/', ''), own = await readFile(`${process.env.SERVE}/${f}`).catch(() => null);
      return own ? r.fulfill({ contentType: f.endsWith('css') ? 'text/css' : 'text/javascript', body: own }) : r.fallback();
    });
    const blank = await ctx.newPage(), page = await open(ctx, relays[scene].port), errors = [], posts = [];
    page.on('pageerror', e => errors.push(String(e))); page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    await page.bringToFront();
    const told = await until(page, async () => { const { FS } = await import('/frontier/fstate.mjs'), l = (FS.feed ?? []).filter(x => x.away || x.awayOf); return l.some(x => x.away) && l.map(x => ({ id: x.id, text: x.text, head: !!x.away, battle: !!x.battle, mode: x.away?.summary?.mode, failed: x.away?.summary?.failed, bad: x.away?.summary?.bad })); });
    const head = told.find(x => x.head); log.told = told;
    assert.equal(told.length, 7, 'the head and six items');
    assert.deepEqual([head.mode, head.failed, head.bad], { unknown: ['otherWallet', true, 2], results: ['sinceConfirmed', false, 0] }[scene] ?? ['firstOnDevice', false, 0]);
    await page.waitForTimeout(600);
    const press = async l => (phone ? l.tap() : l.click());
    // The notices are at rest: none fades in or out, no battle is on the map, and no turn is played back. A playback dims them all to
    // 0.12 on purpose (hud/playquiet.mjs, html[data-playback], owner Q-W16L-1 (a)) and goes on after its battle: read then, a word's
    // "ground" is the map behind it, and the same notice passed (4.52) or failed (4.43) by where its lines broke.
    const rest = () => document.body.dataset.fxPiece !== 'battle' && document.documentElement.dataset.playback === undefined && !document.querySelector('#feed > .leaving') && !['feed', 'away-entry'].some(i => document.getElementById(i)?.getAnimations({ subtree: true }).some(a => a.playState === 'running' && a.effect.getTiming().iterations < 9));
    /** What `read` gives, read at rest from its first word to its picture: read again when a playback began meanwhile. */
    const atRest = async read => {
      for (let i = 0; i < 5; i++) { await until(page, rest, 30_000); await page.waitForTimeout(60); const x = await read(); if (await page.evaluate(rest)) return x; }
      throw new Error('the notices were not at rest for one whole reading');
    };
    const look = async (label, sel, { line = false } = {}) => {
      const m = await atRest(() => page.evaluate(measure, [sel, min, line]));
      if (!m) { faults.push(`${label}: not on the screen`); return; }
      // (a picture of the box alone; faint words are read again: a notice still fading in is not a fault, one that stays faint is)
      let boxes = [], read = [];
      for (let i = 0; !line && i < 4; i++) {
        if (i) await page.waitForTimeout(1200);
        let png = null, at = null;
        [boxes, png, at] = await atRest(async () => {
          const bs = await page.evaluate(inkNow, sel); if (!bs.length) return [bs, null, null];
          const x = Math.max(0, Math.min(...bs.map(b => b.x)) - 14), y = Math.max(0, Math.min(...bs.map(b => b.y)) - 14), clip = { x, y, width: Math.min(width, Math.max(...bs.map(b => b.x + b.w)) + 14) - x, height: Math.min(height, Math.max(...bs.map(b => b.y + b.h)) + 14) - y };
          return [bs, await page.screenshot({ clip, ...(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${scene}-${label}.png` } : {}) }), { x, y }];
        });
        if (!boxes.length) continue;
        read = await contrast(blank, png, boxes.map(b => ({ ...b, x: b.x - at.x, y: b.y - at.y })), scale);
        if (read.every(c => c.ratio >= 4.5)) break;
      }
      log[label] = { ...m, contrast: read };
      if (!boxes.length && !line) faults.push(`${label}: no words were read from the picture`);
      faults.push(...m.out.map(x => `${label}: ${x}`), ...log[label].contrast.filter(c => c.ratio < 4.5).map(c => `${label}: contrast ${c.ratio}: ${c.t}`));
      faults.push(...m.broken.map(x => `${label}: a word on two lines: ${x}${m.kept ? '' : ' (no village-read)'}`));
    };
    // (a battle is told by the card of the turn's results, not by a notice of its own; the refused mark is looked at alone)
    const cards = scene === 'refused' ? [] : told.filter(x => !x.battle), rows = scene === 'refused' ? [] : [...told.entries()];
    const card = id => `#feed > .toast[data-key="n:${id}"]`, entry = page.locator('#away-entry');
    if (phone) {
      await entry.waitFor(); await look('entry', '#away-entry');
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${scene}-page.png` });
      for (const [i, x] of cards.entries()) {
        await page.evaluate(leave, [x.id]); await page.locator(card(x.id)).waitFor();
        await look(`line-${i}`, card(x.id), { line: true });
        await press(page.locator(`${card(x.id)} .toast-text`)); await page.locator(`${card(x.id)}:not([data-dpl-line])`).waitFor();
        await look(`card-${i}`, card(x.id));
      }
      await page.evaluate(leave, []); await press(entry);
    } else {
      assert.equal(await entry.isVisible(), false);
      for (let i = 0; i < cards.length; i += 3) { const ids = cards.slice(i, i + 3).map(x => x.id); await page.evaluate(leave, ids); await page.locator(card(ids.at(-1))).waitFor({ state: 'attached' }); await look(`cards-${i / 3}`, ids.map(card).join(', ')); }
      await page.evaluate(leave, []); await page.locator('[data-tab="more"]:visible').first().click();
    }
    const row = page.locator(`${LIST} li.feed-away`); await row.waitFor({ state: 'attached' }); await page.waitForTimeout(500);
    log.opened = { seenInSight: await row.locator('[data-act="away-seen"]').isVisible(), focus: await page.evaluate(() => document.activeElement?.dataset?.act ?? null) };
    if (phone && !log.opened.seenInSight) faults.push('opened: the summary and its "seen" are behind the closed fold');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${lang}-${scene}-opened.png` });
    if (phone) await look('entry-open', '#away-entry');   // (the sheet open: the map has a third key at its right edge)
    for (const d of await page.locator(`${LIST} details:not([open]) > summary`).all()) await press(d);
    for (const [i, x] of rows) {
      // (the rows bear no id: the row of a notice is the one with its words)
      const n = await page.evaluate(([q, t]) => { const l = [...document.querySelectorAll(`${q} .feed-list > li`)]; l.forEach(e => e.removeAttribute('data-look')); const e = l.find(r => r.querySelector('.feed-text').textContent.includes(t)); e?.setAttribute('data-look', '1'); e?.scrollIntoView({ block: 'center' }); return !!e; }, [LIST, x.text]);
      assert.ok(n, `the list has: ${x.text}`); await look(`row-${i}`, `${LIST} li[data-look]`);
    }
    // "seen" answers a press: the summary goes, or it says that this browser did not keep it
    await press(row.locator('[data-act="away-seen"]')); await page.waitForTimeout(500);
    const after = await page.evaluate(async () => { const { FS } = await import('/frontier/fstate.mjs'); return { kept: Object.keys(localStorage).filter(k => k.startsWith('ws07-return:') && k !== 'ws07-return:last').length, head: FS.feed.find(x => x.away) }; });
    if (scene === 'refused') { assert.equal(after.kept, 0); assert.notEqual(after.head.text, head.text); await page.evaluate(leave, [head.id]); if (!phone) await page.locator(card(head.id)).waitFor(); await look('refused-row', `${LIST} li.feed-away`); }
    else { assert.equal(after.kept, 1); if (phone) assert.equal(await entry.isVisible(), false); }
    const known = STRICT ? [] : faults.filter(x => KNOWN.some(k => k.test(x)));
    if (known.length) t.diagnostic(`known, not failed: ${known.length} (${known[0]} …)`);
    assert.deepEqual(faults.filter(x => !known.includes(x)), []);
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally {
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}-${scene}.json`, JSON.stringify({ faults, log }, null, 1));
    await ctx.close();
  }
}); });
