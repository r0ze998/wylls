// The expedition return card (hud/returncard.mjs) is readable where a player sees it (p3-returncard-phone-readability,
// 2026-12-25): the real game page on the fixture server (server.mjs: a FIXTURE herald, no chain; ws07/nokey-page.mjs: no
// key), at 390 x 844 and 1440 x 900, in both languages, inside the hand bar's card "check the expedition". Each phase is an
// observation written by hand here, put in the page's own store and drawn by the page itself. Measured on the return card:
// nothing is cut, runs out of the card or lies over other words, no word is on two lines, the step in hand and the numbers
// of the steps are drawn, every line can be brought clear of the bars, and words stand out from their ground (4.5:1, the
// ground read from the picture). The keys of the whole card are measured too. Muted; nothing is signed or sent.
//   PORT=<port> (default: any free one)   SHOTS=<directory for pictures and measurements>   ONLY=<states, by commas>
//   SCREEN_FILE=<another returncard.mjs to try instead: main's shows the faults>
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startServer } from './server.mjs';
import * as NK from './ws07/nokey-page.mjs';
import { faint, steady, until } from './until.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { REPORT_SCHEMA, requestDigest } from '../../permutation-server/web/frontier/fexpedition.mjs';
import { canonicalExpeditionAccounts, canonicalExpeditionRoles } from '../../permutation-server/web/frontier/fexpedition-identity.mjs';

const SHOTS = process.env.SHOTS ?? null, POP = '#hand-pop', CARD = `${POP} .expedition-return`;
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

// ---- the observations (public fixture request; no key, no chain, no result of a run)
const REQUEST = JSON.parse(readFileSync(new URL('../../frontier-node/crates/fclient/tests/fixtures/original_resident_draft_v1.json', import.meta.url), 'utf8')).cases[0].request;
const CLOSED = { dispatch_available: false, admitted: false, signed: false, enqueued: false, automatic_send: false, completion_proven: false, history_verified: false };
function report(next, observed, action = null, blocker = 'NoResidentDraftAtThisStage') {
  const r = REQUEST, c = canonicalExpeditionAccounts(r), slot = (BigInt(r.min_slot) + 10n).toString(), blocked = next === null;
  return { schema: REPORT_SCHEMA, status: blocked ? 'blocked' : 'preview', stage: 'plan', request_digest: requestDigest(r), scope: r,
    source: { kind: 'single_snapshot_source', read_calls: '1', coherent: true, single_response: true, context_slot: slot, digest: 'ab'.repeat(32), authority_verified: false, freshness: 'unknown', complete_world_view: false },
    blocker: blocked ? { code: 'ResidentNotFound' } : null,
    facts: blocked ? null : { key: `original-expedition-review:${r.host}:${c.standing_key}:${r.original_owner}`, kind: 'original-expedition-review', host: r.host, standing_key: c.standing_key,
      original_owner: r.original_owner, accounts: c.accounts, next_prerequisite: next, observed, min_slot: r.min_slot, context_slot: slot,
      clock: { slot, unix_timestamp: '1000', bell: '10', status_promoted_by_clock: false }, coherent: true, provenance_verified: false, tag: null, instruction: null, ...CLOSED,
      denials: ['OriginalHostDispatchUnavailable', 'SourceProvenanceUnverified', 'HistoryUnverified', 'ExecutionEvidenceUnverified', 'SignerAbsent', 'SliceDoesNotEnqueue', 'SnapshotCurrencyUnknown'] },
    draft: action ? { kind: 'closed-resident-role-draft', action, roles: canonicalExpeditionRoles(r, action), dispatch_available: false, admitted: false } : null,
    draft_blocker: blocked || action ? null : blocker, ...CLOSED };
}
const stay = over => ({ kind: 'original-host-wide-resident', entry: 0, state: 1, unit: 0, troops_milli: '600000', pending_bell: '0', resolved_next: '10', return_units: null, reserve_after: null, ...over });
const bridge = state => ({ kind: 'owned-bridge-v2', slot: 0, state, depart_bell: '9', arrive_bell: '12', destination_bound: true });
/** state → [its phase on the card, the observation]: every phase, every reason to wait, the widest figures. */
const STATES = {
  unavailable: ['unavailable', report(null)],
  resolution: ['expedition-pending', report('OriginalDepartureResolution', bridge('Departed'))],
  settlement: ['expedition-pending', report('OriginalDepartureSettlement', bridge('Departed'))],
  reveal: ['expedition-pending', report('RevealOrGatherEvidence', bridge('Settled'))],
  destroyed: ['expedition-pending', report('OriginDestroyedSettlementOrCleanupEvidence', bridge('DestroyedAtOrigin'))],
  destination: ['expedition-pending', report('DestinationResolveOrSettlementEvidence', bridge('Gathered'))],
  resident: ['resident', report('OwnerDissolve', stay(), 'Dissolve')],
  'no-proposal': ['resident', report('OwnerDissolve', stay(), null, 'WalletProposalRequired')],
  leave: ['leave-pending', report('ResolveVoluntaryLeave', stay({ pending_bell: '9', resolved_next: '9' }))],
  return: ['return-pending', report('ReturnOriginalReserve', stay({ state: 3, pending_bell: '9', troops_milli: '4294967000', return_units: '4294967', reserve_after: '4294967295' }), 'Return')],
};

/** Put one observation in the page's store, the card open on the village, and draw it. */
async function put([rep, request]) {
  const { FS, invalidate } = await import('/frontier/fstate.mjs');
  const h = FS.holdings[0];
  FS.season = { ...FS.season, programVersion: 16388 };
  Object.assign(FS, { compose: null, explore: null, report: null, inspectOpen: false, guideOpen: false, tab: 'map', activeHolding: 0, selected: { kind: 'tile', p: h.p, q: h.q, idx: h.tile }, hand: { host: null, pop: 'expedition-inspect' } });
  FS.expeditionPreview = { p: request.standing.p, q: request.standing.q, sequence: '0', status: rep.status, request, report: rep, error: null };
  invalidate('map', 'panel', 'tabs', 'rail'); await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
}

/** What is wrong with the card as drawn. */
function measure([popSel, sel, min]) {
  const card = document.querySelector(sel); if (!card) return null;
  const box = document.querySelector(popSel), out = [], broken = [], say = t => t.replace(/\s+/g, ' ').trim().slice(0, 70);
  card.scrollIntoView({ block: 'start' });
  const B = box.getBoundingClientRect(), shown = e => e.checkVisibility() && e.getClientRects().length, all = [card, ...card.querySelectorAll('*')].filter(shown);
  const nodes = []; { const w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) if (n.data.trim() && shown(n.parentElement)) nodes.push(n); }
  const rects = (n, a = 0, b = n.data.length) => { const g = document.createRange(); g.setStart(n, a); g.setEnd(n, b); return [...g.getClientRects()].filter(r => r.width > 1); };
  if (box.scrollWidth > box.clientWidth + 1) out.push(`the card scrolls sideways: ${box.scrollWidth} > ${box.clientWidth}`);
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page is wider than the screen');
  for (const e of all) if (e.clientWidth && e.scrollWidth > e.clientWidth + 1) out.push(`cut: ${say(e.textContent)}`);
  const words = nodes.flatMap(n => rects(n).map(r => [r, n]));
  words.forEach(([a, n], i) => {
    if (a.left < B.left - .5 || a.right > B.left + box.clientLeft + box.clientWidth + .5) out.push(`out of the card: ${say(n.data)}`);
    for (const [b, m] of words.slice(i + 1)) if (n !== m && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4) out.push(`words over words: ${say(n.data)} / ${say(m.data)}`);
  });
  const seg = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  for (const n of nodes) for (const w of seg.segment(n.data)) if (w.isWordLike && w.segment.length > 1 && new Set(rects(n, w.index, w.index + w.segment.length).map(r => Math.round(r.top / 6))).size > 1) broken.push(`${n.data.slice(Math.max(0, w.index - 8), w.index)}[${w.segment}]${n.data.slice(w.index + w.segment.length, w.index + w.segment.length + 6)}`);
  // the numbers of the three steps are drawn, and inside the card
  const ol = card.querySelector('ol'), li = ol ? [...ol.children] : [];
  if (li.length !== 3) out.push(`${li.length} steps`);
  for (const e of li) if (getComputedStyle(e).listStyleType !== 'decimal') out.push(`a step without its number: ${say(e.textContent)}`);
  // each line can be brought clear of the bars
  for (const e of card.querySelectorAll('p, li')) {
    e.scrollIntoView({ block: 'center' });
    const q = [...e.getClientRects()].find(r => r.width > 1), hit = q && document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
    if (q && !e.contains(hit) && !hit?.contains(e)) out.push(`under ${hit?.id || hit?.className || hit?.tagName}: ${say(e.textContent)}`);
  }
  const keys = [...box.querySelectorAll('button, summary, input, select')].filter(shown).map(k => { const r = k.getBoundingClientRect(); return [say(k.getAttribute('aria-label') || k.textContent), Math.round(r.width), Math.round(r.height)]; });
  card.scrollIntoView({ block: 'start' });
  const at = e => { const r = e.getBoundingClientRect(); return [Math.round(r.left - B.left), Math.round(r.top - card.getBoundingClientRect().top), Math.round(r.width), Math.round(r.height)]; };
  return { out: [...new Set(out)], broken: [...new Set(broken)], small: keys.filter(k => k[1] < min || k[2] < min), keys, lines: [...card.querySelectorAll('p, li')].map(e => [say(e.textContent), ...at(e)]), pop: [Math.round(B.width), Math.round(B.height), box.scrollHeight], text: card.innerText };
}
/** The return card's words in sight now, with their ink. */
function inkNow([popSel, sel, from]) {
  const card = document.querySelector(sel), box = document.querySelector(popSel); if (!card) return null;
  card.scrollIntoView({ block: 'start' }); const top = box.scrollTop; box.scrollTop += from;
  const B = box.getBoundingClientRect(), boxes = [], w = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility()) continue;
    const g = document.createRange(); g.selectNodeContents(n);
    for (const r of g.getClientRects()) if (r.width > 1 && r.top > B.top && r.bottom < B.bottom && [r.y + 1, r.bottom - 1].every(y => document.elementFromPoint(r.x + r.width / 2, y)?.closest(sel))) boxes.push({ t: n.data.trim().slice(0, 50), x: r.x, y: r.y, w: r.width, h: r.height, at: Math.round(r.y - card.getBoundingClientRect().y), color: getComputedStyle(e).color });
  }
  return { boxes, more: card.getBoundingClientRect().bottom > B.bottom && box.scrollTop > top - 1, step: Math.round(B.height * .6) };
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
describe('the expedition return card', { concurrency: 4 }, () => { for (const [name, width, height, min] of [['phone', 390, 844, 44], ['desktop', 1440, 900, 24]]) for (const lang of ['ja', 'en']) test(`${name}, ${lang}`, { timeout: 180_000 }, async () => {
  const phone = name === 'phone', scale = phone ? 2 : 1, ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}), locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', reducedMotion: 'reduce' });
  try {
    await NK.prepare(ctx, srv.viewer, { lang }); await ctx.addInitScript(quiet); ctx.setDefaultTimeout(10_000);
    const page = await ctx.newPage(), blank = await ctx.newPage(), errors = [], posts = [], log = {}, faults = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', r => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
    if (process.env.SCREEN_FILE) await page.route('**/frontier/hud/returncard.mjs*', async r => r.fulfill({ contentType: 'text/javascript', body: await readFile(process.env.SCREEN_FILE) }));
    await page.bringToFront();
    await page.goto(`${NK.pageBase(port)}/frontier/index.html`, { timeout: 30_000 });
    await page.waitForFunction(() => /\d/.test(document.getElementById('bell-chip')?.textContent ?? '') && document.body.dataset.stage !== 'loading', null, { timeout: 60_000 });
    await until(page, async () => { const { FS } = await import('/frontier/fstate.mjs'); return FS.playReady && FS.meStatus === 'ready' && FS.holdings?.length > 0 && FS.overviews?.size; }, null, { timeout: 60_000 });
    await page.waitForTimeout(1500);
    // (the notices of a slow or lost read are not this card's; the check itself brings them on by holding the reads below)
    await page.evaluate(() => { const x = new CSSStyleSheet(); x.replaceSync('#feed, #mile-banner, #stale-banner, .banner.error { display: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, x]; });
    // (while the states are looked at, the page's own next reads wait: they would draw the world's records over the state)
    await page.route(u => /^\/(h|gw)\//.test(u.pathname), () => {}); await page.waitForTimeout(300);
    for (const [state, [phase, rep]] of Object.entries(STATES).filter(([s]) => !only || only.includes(s))) {
      const sign = `${CARD}[data-return-phase="${phase}"]`; let m = null;
      // (a read held above gives up after its 12 s, and the page draws its own answer over the state, also between measuring and a picture: then from the start)
      for (let tries = 0, whole = false; tries < 6 && !whole; tries++) {
        await page.evaluate(put, [rep, REQUEST]); await page.waitForTimeout(120); if (!await page.locator(sign).count()) continue;
        const now = await page.evaluate(measure, [POP, sign, min]); if (!now) continue;
        m = now; m.contrast = []; whole = true;
        for (let i = 0, from = 0; i < 5; i++) {
          const [w, png] = await steady(page, sign, () => page.evaluate(inkNow, [POP, sign, from]), () => page.screenshot(SHOTS ? { path: `${SHOTS}/${name}-${lang}-${state}${i ? `-${i}` : ''}.png` } : {})); if (!w) { whole = false; break; }
          m.contrast.push(...await contrast(blank, png, w.boxes, scale)); if (!w.more) break; from += w.step;
        }
      }
      if (!m) { faults.push(`${state}: ${sign} is not on the screen: ${await page.evaluate(() => document.getElementById('hand-pop')?.innerText.slice(0, 300))}`); continue; }
      log[state] = m;
      const seen = new Set(m.contrast.map(c => c.t));
      if (seen.size < 6) faults.push(`${state}: only ${seen.size} lines were seen`);
      for (const x of m.out) faults.push(`${state}: ${x}`);
      for (const [t, w, h] of m.small) faults.push(`${state}: a key of ${w} x ${h}: ${t}`);
      for (const x of m.broken) faults.push(`${state}: a word on two lines: ${x}`);
      for (const c of faint(m.contrast)) faults.push(`${state}: contrast ${c.ratio}: ${c.t}`);
      if (/ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i.test(m.text)) faults.push(`${state}: a word that must not be said: ${m.text}`);
    }
    if (SHOTS) await writeFile(`${SHOTS}/${name}-${lang}.json`, JSON.stringify({ faults, log }, null, 1));
    assert.deepEqual(faults, []);
    assert.deepEqual([errors, posts], [[], []]);
    await NK.assertKeyless(ctx, assert);
  } finally { await ctx.close(); }
}); });
