#!/usr/bin/env node
// fix-lp69 (owner Q-LP69-1 (a), r0ze 2026-12-06 22:05; loop-play69 BREAK-1): on a phone held sideways (the sheet layout,
// phonelayout.mjs SIDE_SHEET) the goal card's race line is clamped to two lines, and a council race line — the player's
// council half with #513's counter-vote clause and the rival's half before it — needed three: its end, the turns left
// 「（あと10ターン）」, was cut. Sideways the race line now says the council in short words (goalhud.mjs
// race.diplomacySide, raceHtml's .dg-race-side), e.g. 「あなた：会議 1/2・票2/3（フィヨルダル反対2）・次 t123（あと10）」;
// upright and the card's own council part keep the long words. EN: main's words were whole with macOS fonts but cut in
// 19 of 162 cases with CI's Linux fonts (667x375 / 667x360), so EN says the same short form
// ("You: council 1/2 · votes 2/3 (Fjordal −2) · next turn 123 (in 10)").
//
//   node fix-lp69-check.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR] [--view 667x375,667x360,740x360,390x844] [--lang ja,en]
//
// Each view × language, a fresh context: joined by the in-page world's KEYLESS test join (nothing signs), 12 turns, the
// drawer closed. Then for every case — the player's council half (every castle rival as the counter-voter, Fjordal too,
// and no clause; the next council in 29 turns, this turn, and being counted) alone and after each kind of rival half
// (castles one more / held, co-winners, science, great work, marker, a rival's council, a rival one council from
// winning) — the race line's inside is written as the page writes it (goalhud.mjs raceHtml) and measured at once:
//   S0  (resume-pr707, owner Q-PP-1 (a), r0ze 2026-12-11 03:26) on a phone under the play strip (goalhud.mjs dg-play-fold)
//       every council line is ONE line, clipped with "…". Sideways that line is the FULL text (Q-R707-1 (a): not the
//       short words), text-overflow "…". S1–S3 then measure it as a tap shows it (the <body> class dpl-race-full
//       upright / dpl-full-race sideways): whole, so S1's two-line clamp is not asked there. Sideways under the strip
//       the tap shows that full text, the turns left included (Q-R707-1 (a)).
//   S1  sideways, the open card (not the play strip): the short words show (the long ones hidden), the line is still
//       clamped to two lines, and it is WHOLE in at most two lines (scrollHeight ≤ clientHeight + 1), its last
//       character inside the line's box. Under the play strip the tap shows the full text instead, whole.
//   S2  sideways: the turns left are visible — the shown text ends with the countdown. Short words: 「（あとN）」 /
//       「（このターン）」 / "(in N)" / "(this turn)". Full text (the strip, tapped): 「（あとNターン）」 / "(in N turns)".
//   S3  upright: the long words show (the short ones hidden), whole
// Always: no request off the site, no non-GET, no page / console / HTTP error, no signature. Muted (scripts/browser/muted.mjs).
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { TEXT, raceHtml, raceLine } from './src/goalhud.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' }, view: { type: 'string', default: '667x375,667x360,740x360,390x844' }, lang: { type: 'string', default: 'ja,en' },
} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const fails = [];
let oks = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };

const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
function router(offsite) {
  return async r => {
    const u = new URL(r.request().url());
    if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
    if (r.request().method() !== 'GET') { offsite.push(`${r.request().method()} ${u.href}`); return r.abort('blockedbyclient'); }
    let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
    if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
    const full = rel === null ? null : await file(rel);
    if (full) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
    return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
  };
}
function countSigns() {
  const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign) return;
  const sign = S.sign; globalThis.__lp69Signs = 0;
  S.sign = function (...a) { let t = null; try { t = new TextDecoder().decode(a[2]); } catch {} if (t !== 'Wylls demo preflight') globalThis.__lp69Signs++; return sign.apply(this, a); };
}

// the cases: the player's council half × the rival's half (raceModel's shape: goalhud.mjs raceLine / raceWords)
const NOW = 113, PLAYER = 3;
function cases() {
  const out = [];
  const yous = [];
  for (const by of [0, 1, 2, 4, 5, null]) for (const next of [NOW + 29, NOW, NOW - 1]) {
    yous.push({ path: 'diplomacy', nation: PLAYER, k: 1, need: 2, votes: 6, needVotes: 3, next, now: NOW, left: null, ...(by === null ? {} : { against: { by, k: 2 } }) });
  }
  const rivals = [null,
    { nation: 5, path: 'territory', oneMore: 20, k: 2, need: 3, left: null, long: 0 },
    { nation: 5, with: [1], path: 'territory', oneMore: 20, k: 2, need: 3, left: null, long: 0 },
    { nation: 1, path: 'territory', k: 3, need: 3, long: 0, left: 17 },
    { nation: 1, path: 'science', k: 2, need: 3, left: 12 },
    { nation: 2, path: 'economy', pct: 77, left: 9 },
    { nation: 4, path: 'exploration', held: 47, hold: 65, left: 18 },
    { nation: 0, path: 'diplomacy', k: 0, need: 2, votes: 3, needVotes: 3, next: NOW + 29, now: NOW, left: null },
    { nation: 0, path: 'diplomacy', k: 1, need: 2, votes: 3, needVotes: 3, next: NOW + 29, now: NOW, left: null },
  ];
  for (const you of yous) for (const rival of rivals) out.push({ you, ...(rival ? { rival } : {}) });
  return out;
}
// what is shown of the race line, with each case written in as the page writes it; measured in the same task (no redraw between)
// (resume-pr707, owner Q-PP-1 (a), r0ze 2026-12-11 03:26: "Keep rival line in sight as ONE clipped line ending in "…"; tap
//  shows it whole" — on a phone, under the play strip (goalhud.mjs dg-play-fold). `whole`: the <body> class a tap sets —
//  phoneplay.mjs RACE_FULL upright, phonelayout.mjs SIDE_FULL.race sideways —, added for the measure and taken off after)
function measure([htmls, whole = null]) {
  const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  const r = document.querySelector('#demo-goal .dg-race');
  if (!r) return null;
  const strip = !!r.closest('#demo-goal.dg-play-fold.folded');
  if (whole) document.body.classList.add(whole);
  const keep = r.innerHTML, out = [];
  for (const h of htmls) {
    r.innerHTML = h;
    const full = r.querySelector(':scope > .dg-race-full'), side = r.querySelector(':scope > .dg-race-side');
    const vis = full || side ? [full, side].filter(shown) : [r];
    const text = vis.map(e => e.textContent).join('');
    const cs = getComputedStyle(r), lh = parseFloat(cs.lineHeight) || 13, pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const box = r.getBoundingClientRect();
    let last = null;
    const node = vis.length === 1 ? [...vis[0].childNodes].filter(n => n.nodeType === 3).at(-1) : null;
    if (node && node.length) { const g = document.createRange(); g.setStart(node, node.length - 1); g.setEnd(node, node.length); const q = g.getBoundingClientRect(); last = { inside: q.width > 0 && q.bottom <= box.bottom - parseFloat(cs.paddingBottom) + 0.5 && q.right <= box.right + 0.5 && q.top >= box.top - 0.5 }; }
    out.push({ text, strip, which: vis.map(e => e.className || 'dg-race').join('+'), sh: r.scrollHeight, ch: r.clientHeight, sw: r.scrollWidth, cw: r.clientWidth, lines: Math.round((r.scrollHeight - pad) / lh), h: box.height, lh, pad, clamp: cs.webkitLineClamp || cs.getPropertyValue('-webkit-line-clamp'), ellipsis: cs.textOverflow, ws: cs.whiteSpace, ww: Math.round(box.width), last });
  }
  r.innerHTML = keep;
  if (whole) document.body.classList.remove(whole);
  return out;
}

const browser = await chromium.launch(muted({ headless: true }));
for (const lang of opt.lang.split(',')) for (const v of opt.view.split(',')) {
  const [w, h] = v.split('x').map(Number), side = w > h, tag = `${lang} ${v}`;
  setLang(lang);
  const t = TEXT[lang], all = cases();
  const htmls = all.map(c => raceHtml(c, t)), longs = all.map(c => raceLine(c, t)), shorts = all.map(c => raceLine(c, t, true));
  setLang('en');
  const context = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  const offsite = [], problems = [];
  await context.route('**/*', router(offsite));
  await context.addInitScript(countSigns);
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/^The AudioContext encountered an error from the audio device/.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.goto(`${o}${pre}?lang=${lang}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'attached', timeout: 30_000 });
  await sleep(1200);
  if (side) {
    const up = await page.evaluate(() => { const u = document.getElementById('demo-upright'); return !!u && getComputedStyle(u).display !== 'none'; });
    for (let k = 0; up && k < 3; k++) {
      try { await page.locator('#demo-upright [data-du="go"]').tap({ timeout: 10_000 }); break; } catch (e) {
        const still = await page.evaluate(() => { const u = document.getElementById('demo-upright'); return !!u && getComputedStyle(u).display !== 'none'; });
        if (!still) break;
        if (k === 2) throw e;
      }
    }
    await sleep(600);
  }
  const j = await page.evaluate(async p => (await globalThis.__wyllsDemo.world()).testPlay.join(p), PLAYER);
  check(j?.ok === true, `[${tag}] joined nation ${PLAYER} by the world's keyless test join`);
  for (let i = 0; i < 12; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(80); }
  await sleep(1500);
  for (let i = 0, calm = 0; i < 12 && calm < 3; i++) { if (await page.evaluate(() => document.getElementById('panel')?.dataset.drawer === 'open')) { calm = 0; await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click()); } else calm++; await sleep(400); }
  let M = null;
  for (let k = 0; k < 10 && !M; k++) { M = await page.evaluate(measure, [htmls]); if (!M) await sleep(500); }
  check(!!M, `[${tag}] the race line is on the card`);
  // S0 (owner Q-PP-1 (a)): under the phone's play strip every council line is ONE line (clipped, "…"); S1–S3 below then
  // measure it as a tap shows it — whole (Q-LP69-1 (a): the short words sideways, the turns left in sight)
  const strip = !!M?.[0]?.strip;
  if (strip) {
    const many = M.filter(x => Math.round((x.h - x.pad) / x.lh) > 1);
    const full = side ? M.filter(x => x.text !== longs[M.indexOf(x)] || x.which !== 'dg-race-full' || x.ellipsis !== 'ellipsis') : [];
    check(!many.length && !full.length, `[${tag}] S0 (Q-PP-1 (a)${side ? ', Q-R707-1 (a)' : ''}) under the play strip all ${M.length} council race lines are ONE line${side ? ' of the full text, ending in "…"' : ''} (${M.length - many.length - full.length} ok${many.length ? `; ${many.length} taller, first "${many[0].text}"` : ''}${full.length ? `; ${full.length} not the clipped full text, first "${full[0].text.slice(0, 80)}" (${full[0].which}, ${full[0].ellipsis})` : ''})`);
    M = await page.evaluate(measure, [htmls, side ? 'dpl-full-race' : 'dpl-race-full']);
  }
  if (M) {
    let bad = 0, worst = 0;
    for (const [i, x] of M.entries()) {
      const c = all[i], want = side && !strip ? shorts[i] : longs[i], ahead = c.you.next >= NOW;
      const fits = x.sh <= x.ch + 1 && (x.sw == null || x.sw <= x.cw + 1);
      // (the play strip, tapped open: the box holds the whole line — scrollWidth and scrollHeight. A range on the
      //  last glyph can sit a pixel outside that box even then, so it is not a second cut.)
      const whole = fits && (strip || !x.last || x.last.inside);
      worst = Math.max(worst, x.lines);
      // (under the play strip, tapped: whole, no clamp — Q-PP-1 (a) "tap shows it whole"; sideways that is the full
      //  text, turns left included — Q-R707-1 (a). The open card sideways keeps the two-line clamp and the short words.)
      const ok = x.text === want && whole && (side && !strip ? String(x.clamp) === '2' && x.lines <= 2 : true);
      const turns = !side || !ahead || ((side && !strip)
        ? (lang === 'ja' ? /（(?:あと\d+|このターン)）$/ : /\((?:in \d+|this turn)\)$/)
        : (lang === 'ja' ? /（(?:あと\d+ターン|このターン)）$/ : /\((?:in \d+ turns|this turn)\)$/)).test(x.text);
      if (!ok || !turns) bad++;
      if (!ok || !turns || i % 9 === 1 || i % 9 === 2) {
        check(ok, `[${tag}] ${side ? 'S1' : 'S3'} case ${i + 1}: ${side && !strip && shorts[i] !== longs[i] ? 'short' : 'full'} words shown (${x.which}), ${x.lines} line(s), scroll ${x.sh} / client ${x.ch}, last char ${x.last ? (x.last.inside ? 'inside' : 'CUT') : '-'}${side ? `, clamp ${x.clamp}` : ''} — "${x.text}"`);
        if (side && ahead) check(turns, `[${tag}] S2 case ${i + 1}: the turns left end the shown line`);
      }
    }
    if (side && !strip) {
      // (a note, not a check: the long words — main's — written plain into the same clamped line, as before this fix)
      const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const B = await page.evaluate(measure, [longs.map(esc)]);
      const cut = (B ?? []).filter(x => x.sh > x.ch + 1).length;
      console.log(`note [${tag}] main's long words sideways: ${cut} of ${B?.length} council race lines cut by the two-line clamp (most lines ${Math.max(...(B ?? []).map(x => x.lines))})`);
    }
    check(!bad, `[${tag}] ${side ? 'S1/S2' : 'S3'} all ${M.length} council race lines${strip ? ' as a tap shows them (Q-PP-1 (a)' + (side ? ', Q-R707-1 (a)' : '') + ')' : ''}: ${side && !strip ? 'short words, whole in ≤ 2 lines, turns left visible' : 'full text, whole, turns left visible'} (${M.length - bad} ok; most lines ${worst})`);
  }
  if (opt.shots) {
    // (the shot: the turn banner gone, the drawer closed; the case: Fjordal's counter-votes, co-winners on one more castle)
    await sleep(3500);
    await page.evaluate(() => document.querySelector('[data-act="drawer-close"]')?.click());
    await sleep(600);
    await page.evaluate(h => { const r = document.querySelector('#demo-goal .dg-race'); if (r) r.innerHTML = h; }, htmls[2 + 9 * 12]);
    await page.screenshot({ path: `${opt.shots}/lp69-${lang}-${v}.png` }).catch(() => {});
  }
  const signs = await page.evaluate(() => globalThis.__lp69Signs ?? 0);
  check(signs === 0, `[${tag}] nothing signed but the load-time self-test (${signs})`);
  check(!offsite.length, `[${tag}] no request off the site, no non-GET (${offsite.slice(0, 3).join(', ') || 'none'})`);
  check(!problems.length, `[${tag}] no page / console / HTTP error (${problems.slice(0, 3).join(' | ') || 'none'})`);
  await context.close();
}
await browser.close();
console.log(`\n${oks} ok, ${fails.length} failed`);
if (fails.length) { for (const f of fails) console.log(`  - ${f}`); process.exit(1); }
