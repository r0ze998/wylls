#!/usr/bin/env node
// The war result screen's TERRITORY TIMELAPSE in the browser (timelapse-full, dev-mgr-1215 item B; spec ch.5 ⑤ point 3,
// handoff PR 5 §4): headless Chromium, MUTED twice over (--mute-audio via scripts/browser/muted.mjs, and the game's own sound,
// music and bell off in localStorage before the page loads — r0ze 2026-12-08 20:12), the built static bundle, no server.
// A war played to its end by an idle player (?war=1&seed=N, the nation joined through the page, the clock skipped a turn at
// a time), then the result screen watched every 400 ms:
//   T1  the parts play one after the other and "Skip" stands in the part that plays: reveal → timeline → timelapse → gone
//       (G1: it used to leave with the reveal); the screen's animation is over in ≤ 30 s, the timelapse ~10 s;
//   T2  the timelapse's turn label and legend are in step: at every sampled turn the legend's six counts = the land rebuilt
//       from the world's own frames (war.frames()) at that turn; it ends at the result's turn;
//   T3  (--skip-in timeline|lapse) one press of Skip while that part plays ends every part: the timelapse at its last turn,
//       no Skip left, the focus on "Keep looking";
//   T4  (--reduced) reduced motion: every part stands at its end at once, no Skip;
//   T5  (--reload) the finished world reloaded: the result screen and its timelapse (last turn) come back;
//   T7  (Q-TL-1/2, r0ze 19:34) the marks while it plays: one ring pulse per castle event and one † per betrayal of the
//       timeline (the canvas's own count), none left at the end; stills of the canvas with a † and with a pulse;
//   T8  (Q-TL-4) the turn slider: hidden while it plays, under the map once it has ended (also after Skip / reduced
//       motion); ← ×5 moves the map, the turn label and the legend to T−5 with no marks; → back to the end;
//   T9  (G2, item A #751) the timelapse ends on the winner's final frame (victorymoment.mjs drawVictoryFrame, no veil): the
//       canvas says which path (the player's own first, else the record's first); none while it plays, none on a time-up;
//       the slider away from the end takes it off, back at the end puts it back; reduced motion, Skip and a reload too;
//   T6  (--film) filming mode: the pot as "POT" and no "USDC" anywhere on the result screen;
//   every run: no crypto words outside the pot's "Demo USDC" (and its one real-table line), no page / console error, no
//   request off the static host, the game's sound off.
// Stills (--shots DIR): the result screen at the reveal, the timeline, mid-timelapse, the end; a frame strip of the
// timelapse's canvas (one frame a second) as <tag>-strip.png.
//
//   node timelapse-full-check.mjs [--dir dist] [--port 0] [--seed 1] [--lang en|ja] [--phone] [--nation 2]
//                                 [--skip-in none|timeline|lapse] [--reduced] [--reload] [--film] [--shots DIR]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { serveStatic } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, port: { type: 'string', default: '0' }, prefix: { type: 'string', default: '/wylls/' },
  seed: { type: 'string', default: '1' }, lang: { type: 'string', default: 'en' }, phone: { type: 'boolean', default: false }, nation: { type: 'string', default: '2' },
  'skip-in': { type: 'string', default: 'none' }, reduced: { type: 'boolean', default: false }, reload: { type: 'boolean', default: false }, film: { type: 'boolean', default: false },
  shots: { type: 'string' },
} });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); return ok; };
const JA = opt.lang === 'ja', ME = Number(opt.nation);
const tag = `s${opt.seed}-${opt.lang}-${opt.phone ? 'phone' : 'desktop'}${opt.reduced ? '-reduced' : ''}${opt.reload ? '-reload' : ''}${opt.film ? '-film' : ''}${opt['skip-in'] !== 'none' ? `-skip-${opt['skip-in']}` : ''}`;
if (opt.shots) mkdirSync(opt.shots, { recursive: true });
const CRYPTO = /\b(wallet|token|crypto|blockchain|NFT|Solana|USDC|on-chain|lamports?|SOL)\b|ウォレット|トークン|暗号資産|ブロックチェーン/i;
const REAL_LINES = ['At a real table, this would be real USDC', '本番の卓なら、これが本物のUSDC'];

const srv = await serveStatic({ dir: opt.dir, port: Number(opt.port), prefix: opt.prefix });
const browser = await chromium.launch(muted({ headless: true }));
const MUTE_GAME = () => { try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); localStorage.setItem('wylls-bgm:v1', JSON.stringify({ v: 1, on: false })); localStorage.setItem('wylls-bell:v1', JSON.stringify({ v: 1, on: false })); } catch { /* no storage */ } };
const view = opt.phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const context = await browser.newContext({ viewport: view, locale: JA ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block', reducedMotion: opt.reduced ? 'reduce' : 'no-preference', ...(opt.phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
await context.addInitScript(MUTE_GAME);
const page = await context.newPage(), problems = [], offsite = [];
page.on('pageerror', e => problems.push(`page error: ${e.message}`));
page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
page.on('request', r => { const u = new URL(r.url()); if (!(u.protocol === 'data:' || u.protocol === 'blob:' || u.href.startsWith(srv.url))) offsite.push(u.href); });
const shot = async name => { if (opt.shots) await page.screenshot({ path: `${opt.shots}/${tag}-${name}.png` }); };
const url = `${srv.url}?war=1&seed=${opt.seed}&lang=${opt.lang}${opt.film ? '&film=1' : ''}`;
await page.goto(url);
const live = (fn, arg) => page.evaluate(async ([f, a]) => { const w = await globalThis.__wyllsDemo.world(); return new Function('w', 'a', `return (${f})(w, a)`)(w, a); }, [fn.toString(), arg ?? null]);
const goal = () => live(w => w.goal());

// ------------------------------------------------------------------ join and play to the end
await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
check(await page.evaluate(() => JSON.parse(localStorage.getItem('ps-ffx:v1') ?? '{}').muted === true && JSON.parse(localStorage.getItem('wylls-bgm:v1') ?? '{}').on === false), 'the game\'s own sound and music are off (and the browser is --mute-audio)');
await page.locator('[data-act="pick-faction"]').nth(ME).click();
const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
await go.waitFor({ state: 'visible', timeout: 30_000 });
await go.click();
let me = null;
for (let i = 0; i < 160 && !me; i++) { await sleep(250); me = (await live(w => w.summary())).me; }
check(!!me, `joined as nation ${ME} (${tag})`);
await page.locator('.panel-close[data-act="drawer-close"]').first().click().catch(() => {});
let g = await goal();
for (let i = 0; i < 140 && !g.result; i++) { await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000)); await sleep(120); g = await goal(); }
check(!!g.result, `the match is over at T${g.result ? g.result.bell - g.posted : '-'} (${g.result?.timeout ? 'time up' : (g.result?.paths ?? []).map(p => `${p.path}:${p.nations}`).join('+')})`);
const END = g.result.bell - g.posted;
// the final frame's path (warresult-hud.mjs finalFrame: momentPlan's lead — the player's own path first), or null (time up)
const WIN = g.result.timeout ? null : ((g.result.paths ?? []).find(p => (p.nations ?? []).includes(g.player)) ?? (g.result.paths ?? [])[0])?.path ?? null;
const finalAt = async () => { for (let i = 0; i < 20; i++) { const f = await page.evaluate(() => document.querySelector('#demo-result .dw-canvas')?.dataset.dwFinal ?? null); if (f || !WIN) return f; await sleep(150); } return null; };
// the land at every turn, rebuilt from the world's frames (what the legend must say)
const truth = await live(w => {
  const fr = w.war.frames(), m = new Map(), at = {};
  for (const f of fr.frames) { for (const [p, q, t, o] of f.set) { const k = `${p},${q},${t}`; if (o === 255) m.delete(k); else m.set(k, o); } const c = [0, 0, 0, 0, 0, 0]; for (const o of m.values()) c[o]++; at[f.T] = c; }
  const log = w.pactLog();
  return { at, betrays: log.filter(x => x.kind === 'betray').length };
});
const countsAt = T => { let best = null; for (const k of Object.keys(truth.at).map(Number).sort((a, b) => a - b)) if (k <= T) best = truth.at[k]; return best; };

const box = page.locator('#demo-result');
await box.waitFor({ state: 'visible', timeout: 30_000 });
await page.waitForSelector('#demo-result.dr-war [data-dw-part="lapse"]', { timeout: 20_000 });
const t0 = Date.now();
// (#751, merged before G2) a won war's victory moment (~3–4 s, #demo-result.dw-vm) plays BEFORE the parts: wait it out and
// time it apart — the parts' own run is this change's; the whole screen is the moment + the parts
let vmMs = 0;
{ const v0 = Date.now(); for (let i = 0; i < 100; i++) { if (!(await page.evaluate(() => !!document.querySelector('#demo-result.dw-vm')))) break; await sleep(100); } vmMs = Date.now() - v0; }
const p0 = Date.now();
say(`     victory moment before the parts: ${(vmMs / 1000).toFixed(1)} s`);
const state = () => page.evaluate(() => ({
  skip: document.querySelector('#demo-result .dw-skip')?.closest('[data-dw-part]')?.dataset.dwPart ?? null,
  reveal: !!document.querySelector('#demo-result .dw-reveal.dw-done'), line: !!document.querySelector('#demo-result .dw-line.dw-all') || !document.querySelector('#demo-result .dw-line'),
  lapse: !!document.querySelector('#demo-result .dw-lapse.dw-done'), turn: Number(document.querySelector('#demo-result .dw-turn')?.dataset.dwTurn ?? -1),
  legend: [...document.querySelectorAll('#demo-result .dw-legend li')].map(li => Number(li.dataset.dwTiles.split(':')[1])),
  focus: document.activeElement?.dataset?.dr ?? document.activeElement?.dataset?.dw ?? document.activeElement?.tagName,
  scrub: (x => (x ? { hidden: x.hidden, value: Number(x.value), max: Number(x.max), text: x.getAttribute('aria-valuetext'), label: x.getAttribute('aria-label') } : null))(document.querySelector('#demo-result .dw-scrub')),
  marks: (c => ({ pulses: Number(c?.dataset.dwPulses ?? 0), betrays: Number(c?.dataset.dwBetrays ?? 0), live: Number(c?.dataset.dwLive ?? 0), kinds: c?.dataset.dwLiveKinds ?? '' }))(document.querySelector('#demo-result .dw-canvas')),
  events: [...document.querySelectorAll('#demo-result .dw-list [data-dw-ev]')].map(e => e.dataset.dwEv),
  final: document.querySelector('#demo-result .dw-canvas')?.dataset.dwFinal ?? null,
}));
const canvasShot = async name => { if (opt.shots) await page.locator('#demo-result .dw-canvas').screenshot({ path: `${opt.shots}/${tag}-${name}.png` }).catch(() => {}); };
const strip = [];
let finalOk = true, scrubHiddenOk = true, markShots = { betray: false, pulse: false };
const grab = () => page.evaluate(() => document.querySelector('#demo-result .dw-canvas')?.toDataURL('image/png') ?? null);

if (opt.reduced) {
  await sleep(600);
  const s = await state();
  check(s.reveal && s.line && s.lapse && s.skip === null, `reduced motion: every part at its end at once, no Skip (${JSON.stringify({ r: s.reveal, l: s.line, m: s.lapse, skip: s.skip })})`);
  check(s.turn === END, `reduced motion: the timelapse shows the last turn (${s.turn} = ${END})`);
  await shot('reduced');
  check(s.marks.pulses === 0 && s.marks.betrays === 0 && s.marks.live === 0, `T7 reduced motion: no marks (${JSON.stringify(s.marks)})`);
  check(s.scrub && !s.scrub.hidden && s.scrub.value === END, `T8 reduced motion: the turn slider stands under the map at T${s.scrub?.value}`);
  { const f = await finalAt(); check(f === WIN, `T9 reduced motion: the last frame ${WIN ? `is ${WIN}'s final frame` : 'has no final frame (time up)'} (${f})`); }
} else {
  // T1–T3: watch the parts
  const hosts = [], samples = [];
  let shots = { reveal: false, timeline: false, mid: false, betray: false, pulse: false }, lastGrab = 0, skipped = false, endAt = null, scrubWhilePlaying = 0, finalWhilePlaying = 0;
  while (Date.now() - t0 < 45_000) {
    const s = await state();
    if (s.skip && hosts.at(-1) !== s.skip) hosts.push(s.skip);
    if (!s.reveal && !shots.reveal && Date.now() - t0 > 3_000) { shots.reveal = true; await shot('1-reveal'); }
    if (s.reveal && !s.line) { await page.locator('#demo-result [data-dw-part="timeline"]').scrollIntoViewIfNeeded().catch(() => {}); if (!shots.timeline && s.skip === 'timeline') { await sleep(2500); shots.timeline = true; await shot('2-timeline'); } }
    if (s.line && !s.lapse) {
      await page.locator('#demo-result [data-dw-part="lapse"]').scrollIntoViewIfNeeded().catch(() => {});
      if (s.turn > 0) samples.push({ T: s.turn, legend: s.legend });
      if (s.scrub && !s.scrub.hidden) scrubWhilePlaying++;
      if (s.final) finalWhilePlaying++;
      for (const k of ['betray', 'pulse']) if (!shots[k] && s.marks.kinds.split(',').includes(k)) { shots[k] = true; await canvasShot(`3-mark-${k}-T${s.turn}`); }
      if (Date.now() - lastGrab >= 1_000 && s.turn > 0) { lastGrab = Date.now(); const d = await grab(); if (d) strip.push({ T: s.turn, d }); }
      if (!shots.mid && s.turn >= END / 2) { shots.mid = true; await shot('3-lapse-mid'); }
    }
    const inPart = opt['skip-in'] === 'timeline' ? s.reveal && !s.line && s.skip === 'timeline' : opt['skip-in'] === 'lapse' ? s.line && !s.lapse && s.turn >= END / 3 : false;
    if (inPart && !skipped) {
      skipped = true;
      await page.locator('#demo-result .dw-skip').click();
      await sleep(400);
      const a = await state();
      check(a.reveal && a.line && a.lapse && a.skip === null && a.turn === END, `T3 Skip pressed in the ${opt['skip-in']}: every part ended at once (timelapse at T${a.turn}, no Skip)`);
      check(a.focus === 'look', `T3 the focus on "Keep looking" after Skip (${a.focus})`);
      break;
    }
    if (s.lapse) { endAt = Date.now() - t0; break; }
    await sleep(400);
  }
  scrubHiddenOk = scrubWhilePlaying === 0; finalOk = finalWhilePlaying === 0; markShots = { betray: shots.betray, pulse: shots.pulse };
  if (opt['skip-in'] === 'none') {
    check(hosts.join('>') === 'reveal>timeline>lapse', `T1 Skip stood in the part that played: ${hosts.join(' > ')}`);
    const fin = await state();
    check(fin.skip === null, 'T1 no Skip once every part has ended');
    const parts = endAt === null ? null : endAt - (p0 - t0);
    check(parts !== null && parts <= 28_000, `T1 the parts (reveal, timeline, timelapse) over in ${parts === null ? '-' : (parts / 1000).toFixed(1)} s (≤ 28 s)`);
    say(`     the whole result screen: ${(endAt / 1000).toFixed(1)} s (victory moment ${(vmMs / 1000).toFixed(1)} s + parts)`);
    check(fin.turn === END, `T2 the timelapse ends at the match's last turn (T${fin.turn} = T${END})`);
  } else check(skipped, `T3 Skip was pressed in the ${opt['skip-in']}`);
  const bad = samples.filter(x => JSON.stringify(x.legend) !== JSON.stringify(countsAt(x.T)));
  check(samples.length >= ({ none: 5, lapse: 1 }[opt['skip-in']] ?? 0) && bad.length === 0, `T2 legend in step with the turn label at ${samples.length} sampled turns${bad.length ? ` — off at T${bad[0].T}: ${bad[0].legend} vs ${countsAt(bad[0].T)}` : ''}`);
}
const fin = await state();
if (!opt.reduced) {
  check(scrubHiddenOk, 'T8 the turn slider is hidden while the timelapse plays');
  check(finalOk, 'T9 no final frame while the timelapse plays');
  { const f = await finalAt(); check(f === WIN, `T9 the timelapse ends ${WIN ? `on ${WIN}'s final frame` : 'with no final frame (time up)'} (${f})`); }
  await canvasShot('5-final');
  if (opt['skip-in'] === 'none') {
    const flips = fin.events.filter(k => k === 'castle' || k === 'retake').length, bets = fin.events.filter(k => k === 'betray').length;
    check(fin.marks.pulses === flips && fin.marks.betrays === bets && fin.marks.live === 0, `T7 marks while it played: ${fin.marks.pulses} pulses / ${flips} castle events, ${fin.marks.betrays} † / ${bets} betrayals; none left at the end`);
    check(markShots.betray || bets === 0, `T7 a † seen on the map during the run${markShots.betray ? '' : ' (not caught by the 400 ms sampling)'}`);
  }
  check(fin.scrub && !fin.scrub.hidden && fin.scrub.value === END && fin.scrub.max === END && fin.scrub.label === (JA ? '領土の移り変わり' : 'Territory, turn by turn'), `T8 the turn slider under the map once it has ended (T${fin.scrub?.value}/${fin.scrub?.max}, "${fin.scrub?.label}")`);
  await page.locator('#demo-result .dw-scrub').focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
  await sleep(200);
  const back = await state();
  check(back.turn === END - 5 && back.scrub.value === END - 5 && JSON.stringify(back.legend) === JSON.stringify(countsAt(END - 5)) && back.marks.live === 0 && /\d/.test(back.scrub.text ?? ''), `T8 ← ×5: the map, the turn label (T${back.turn}), the legend and "${back.scrub.text}" at T${END - 5}, no marks`);
  await canvasShot(`6-scrub-T${END - 5}`);
  check(back.final === null, `T9 the slider away from the end: no final frame (${back.final})`);
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await sleep(200);
  const fwd = await state();
  check(fwd.turn === END && JSON.stringify(fwd.legend) === JSON.stringify(countsAt(END)), `T8 → ×5: back at T${fwd.turn}`);
  { const f = await finalAt(); check(f === WIN, `T9 the slider back at the end: ${WIN ? `${WIN}'s final frame again` : 'still none (time up)'} (${f})`); }
}
check(JSON.stringify(fin.legend) === JSON.stringify(countsAt(END)), `T2 the legend at the end = the land at T${END} (${fin.legend})`);
await page.locator('#demo-result [data-dw-part="lapse"]').scrollIntoViewIfNeeded().catch(() => {});
await shot('4-end');
if (!opt.reduced && opt['skip-in'] === 'none') { const d = await grab(); if (d) strip.push({ T: fin.turn, d }); }

// the frame strip: the canvas once a second, side by side (in the page: no image library here)
if (opt.shots && strip.length) {
  const png = await page.evaluate(async frames => {
    const imgs = await Promise.all(frames.map(f => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = f.d; })));
    const w = 280, h = Math.round(w * imgs[0].height / imgs[0].width), cols = Math.min(6, imgs.length), rows = Math.ceil(imgs.length / cols);
    const c = document.createElement('canvas'); c.width = cols * (w + 4); c.height = rows * (h + 18);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.font = '12px sans-serif'; x.fillStyle = '#222';
    imgs.forEach((im, k) => { const cx = (k % cols) * (w + 4), cy = Math.floor(k / cols) * (h + 18); x.drawImage(im, cx, cy + 16, w, h); x.fillText(`T${frames[k].T}`, cx + 4, cy + 12); });
    return c.toDataURL('image/png');
  }, strip);
  writeFileSync(`${opt.shots}/${tag}-strip.png`, Buffer.from(png.split(',')[1], 'base64'));
  say(`     frame strip: ${strip.length} frames (${strip.map(f => `T${f.T}`).join(' ')})`);
}

// T6 filming mode / every run: the words
const { text, pot } = await page.evaluate(() => { const el = document.querySelector('#demo-result'); let t = el?.innerText ?? ''; const p = []; for (const x of el?.querySelectorAll('[data-pot]') ?? []) { p.push(x.innerText); t = t.replace(x.innerText, ''); } return { text: t, pot: p.join('\n') }; });
let rest = text; for (const r of REAL_LINES) rest = rest.split(r).join('');
check(!CRYPTO.test(rest), `no crypto words on the result screen outside the pot (${(rest.match(CRYPTO) ?? ['none'])[0]})`);
if (opt.film) {
  const all = await page.evaluate(() => document.body.innerText + [...document.querySelectorAll('[title],[aria-label],[alt]')].map(e => `${e.title ?? ''}${e.getAttribute('aria-label') ?? ''}${e.alt ?? ''}`).join(' '));
  check(!/USDC/.test(all) && /\bPOT\b/.test(pot + text), 'T6 filming mode: the pot as "POT", no "USDC" anywhere on the page');
} else { let p = pot; for (const r of REAL_LINES) p = p.split(r).join(''); check(!CRYPTO.test(p.replace(/Demo USDC/g, '')), `the pot says "Demo USDC" (and the one real-table line) and no other crypto word (${(p.replace(/Demo USDC/g, '').match(CRYPTO) ?? ['none'])[0]})`); }

// T5 reload at the result
if (opt.reload) {
  await page.reload();
  await page.waitForSelector('#demo-result.dr-war [data-dw-part="lapse"]', { timeout: 60_000 }).catch(() => {});
  await page.locator('#demo-result [data-dr="look"]').waitFor({ state: 'attached', timeout: 10_000 }).catch(() => {});
  // (the screen comes back and plays from its start: Skip, once it stands, ends it)
  await page.locator('#demo-result .dw-skip').waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {});
  const back = await state();
  check(back.skip === 'reveal' && !back.lapse, `T5 after the reload the result screen plays again from its reveal (Skip in the ${back.skip})`);
  await page.locator('#demo-result .dw-skip').click().catch(() => {});
  await sleep(800);
  const r = await state();
  check(r.lapse && r.turn === END && JSON.stringify(r.legend) === JSON.stringify(countsAt(END)), `T5 reloaded at the result: the result screen and its timelapse (T${r.turn}) come back`);
  { const f = await finalAt(); check(f === WIN, `T9 reloaded: ${WIN ? `${WIN}'s final frame` : 'no final frame (time up)'} (${f})`); }
  await page.locator('#demo-result [data-dw-part="lapse"]').scrollIntoViewIfNeeded().catch(() => {});
  await shot('5-reloaded');
}
check(problems.length === 0, `no console / page error${problems.length ? `: ${[...new Set(problems)].slice(0, 3).join(' | ')}` : ''}`);
check(offsite.length === 0, `no request off the static host${offsite.length ? `: ${offsite.slice(0, 2).join(' ')}` : ''}`);
say(`summary ${tag}: T${END}, ${truth.betrays} betrayals, ${fails.length ? `${fails.length} FAIL` : 'all ok'}`);
await context.close();
await browser.close();
await srv.close?.();
process.exit(fails.length ? 1 : 0);
