#!/usr/bin/env node
// The demo's bell (item ㉓) in a clean headless Chromium, on the real Pages host name (dist/ routed in the browser as
// smoke-bgm.mjs does: no socket, every other request refused and counted). Pre-join: signs nothing.
//
//   node smoke-bell.mjs [--dir dist] [--lang en|ja] [--mobile] [--json FILE] [--pre-join]
//
// Always pre-join: the start button is never pressed, so only the page's load-time Ed25519 test signs (counted as
// smoke.mjs counts it: 0 or 1, any other signature fails). `--pre-join` is accepted so the CI's key-free checker
// (scripts/ci/check-ci-keyfree.py: every demo smoke run there carries it) reads the line as it is.
//
// Checks: the page's sound (`__fxAudio`) is the module the demo set to the 'temple' voice; nothing sounds before the
// first gesture; the turn bell is OFF by default (r0ze 2026-12-07 18:55 "muted by default"): after the gesture the
// turn's toll does NOT sound while Sound itself is on and nothing is stored; Settings → "Turn chime" On (its own row,
// `wylls-bell:v1` {on: true}) → the next toll plays the bell (play('bell') → true, at every turn change: 12 s); Settings
// → Sound off mutes it (the next toll → false, `ps-ffx:v1` {muted: true}), the music's and the bell's switches
// untouched; Sound on again → the next toll sounds; "Turn chime" Off → silent again; the choice outlives a reload. Level: 20 strikes (seeds `bell|1`…`bell|20`, as the page seeds a turn) rendered by the
// bundle's own synth in this browser, each one's BS.1770 integrated loudness (lufs.mjs) inside the SFX band
// -23 ±3 LUFS (Zhao 2023), true-sample peak under -1 dBFS.
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { TYPES } from './serve.mjs';
import { integratedLufs } from './lufs.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' }, prefix: { type: 'string', default: '/wylls/' },
  lang: { type: 'string', default: 'en' }, mobile: { type: 'boolean', default: false }, json: { type: 'string' }, 'pre-join': { type: 'boolean', default: true },
} });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const out = { lang: opt.lang, mobile: opt.mobile };

const o = new URL(opt.origin).origin, root = resolve(opt.dir) + sep, pre = `/${String(opt.prefix).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const offsite = [];
const file = async rel => { const full = normalize(join(root, rel)); return full.startsWith(root) && (await stat(full).catch(() => null))?.isFile() ? full : null; };
const route = async r => {
  const u = new URL(r.request().url());
  if (u.origin !== o) { if (!/^(?:data|blob):/.test(u.protocol)) offsite.push(u.href); return r.abort('blockedbyclient'); }
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : await file(rel);
  if (full) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
};

const browser = await chromium.launch(muted({ headless: true, args: ['--autoplay-policy=user-gesture-required'] }));
try {
  const view = opt.mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } };
  const context = await browser.newContext({ ...view, locale: opt.lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.route('**/*', route);
  await context.addInitScript(() => { globalThis.__smokeSigns = 0; const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign) return; const sign = S.sign; S.sign = function (...a) { globalThis.__smokeSigns++; return sign.apply(this, a); }; });
  // every play of the page's sound, with what it answered (wrapped on the handle the stage calls through)
  await context.addInitScript(() => {
    globalThis.__bellLog = [];
    const t = setInterval(() => {
      const a = globalThis.__fxAudio;
      if (!a || a.__wrapped) return;
      const play = a.play;
      a.play = (name, o) => { const r = play(name, o); globalThis.__bellLog.push({ name, ok: r, seed: o?.seed ?? null, at: Date.now() }); return r; };
      a.__wrapped = true; clearInterval(t);
    }, 20);
  });
  const problems = [];
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  await page.goto(`${o}${pre}`, { waitUntil: 'load' });
  await page.waitForFunction(() => globalThis.__fxAudio?.__wrapped && globalThis.__wyllsDemo?.modules?.['fx/audio.mjs'], null, { timeout: 30000 });
  const same = await page.evaluate(() => { const m = globalThis.__wyllsDemo.modules['fx/audio.mjs'], a = globalThis.__fxAudio; return { voice: m.getBellVoice(), same: m.audio() === a, muted: a.muted, ready: a.ready, choice: a.bellChoice, bellOn: a.bellOn, stored: localStorage.getItem('wylls-bell:v1') }; });
  check(same.voice === 'temple' && same.same, `the page's sound is the demo's module, bell voice "${same.voice}"`);
  check(same.muted === false && same.ready === false, 'a clean browser: not muted, nothing unlocked before a gesture');
  check(same.choice === true && same.bellOn === false && same.stored === null, `a clean browser: the turn bell has its own switch and it is OFF (nothing stored: ${same.stored})`);
  const bells = () => page.evaluate(() => globalThis.__bellLog.filter(x => x.name === 'bell'));
  const before = await bells();
  check(before.every(x => !x.ok), `before the first gesture no bell sounded (${before.length} asked, 0 sounded)`);
  await page.mouse.click(view.viewport.width / 2, 6);   // a gesture that changes nothing (the top bar's background)
  const waitBell = async (n0, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const b = await bells(); if (b.length > n0) return b.at(-1); await sleep(200); } return null; };
  let n = (await bells()).length;
  // off by default: the toll comes (Sound is on, the gesture is made) and does not sound
  const quiet = await waitBell(n);
  const ready = await page.evaluate(() => ({ ready: globalThis.__fxAudio.ready, muted: globalThis.__fxAudio.muted }));
  check(!!quiet && quiet.ok === false && ready.ready === true && ready.muted === false, `by default the turn's toll does not sound (Sound on, unlocked): ${JSON.stringify(quiet)}`);
  // Settings → "Turn chime" On (its own row, next to Sound and Music)
  const toSettings = async () => {
    const tab = page.locator('#tabs [data-tab="more"]').first();
    if (await tab.isVisible().catch(() => false)) await tab.click();
    else await page.evaluate(() => { const S = globalThis.__wyllsDemo.modules['fstate.mjs']; S.FS.tab = 'more'; S.invalidate('panel', 'tabs'); });
  };
  // (the panel redraws at every toll: a row's button is pressed where it is now)
  const press = async (act, v) => {
    const go = () => page.evaluate(([a, w]) => { const b = document.querySelector(`[data-act="${a}"][data-v="${w}"]`); b?.click(); return !!b; }, [act, v]);
    if (!(await go())) { await toSettings(); await sleep(300); return go(); }
    return true;
  };
  await toSettings();
  await page.locator('[data-act="fx-bell"][data-v="on"]').first().waitFor({ timeout: 10000 }).catch(() => {});
  const row = await page.evaluate(() => { const on = document.querySelector('[data-act="fx-bell"][data-v="on"]'), off = document.querySelector('[data-act="fx-bell"][data-v="off"]'); return on && off ? { label: on.closest('.choice-row')?.querySelector('.choice-k')?.textContent ?? '', on: on.getAttribute('aria-pressed'), off: off.getAttribute('aria-pressed'), sound: document.querySelector('[data-act="fx-sound"][data-v="on"]')?.getAttribute('aria-pressed') } : null; });
  check(!!row && row.label === (opt.lang === 'ja' ? 'ターンの合図音' : 'Turn chime') && row.on === 'false' && row.off === 'true' && row.sound === 'true', `Settings has the row "${row?.label}", shown Off while Sound shows On (${JSON.stringify(row)})`);
  check(await press('fx-bell', 'on'), 'Turn chime: On pressed');
  const lsBell = await page.evaluate(() => ({ stored: localStorage.getItem('wylls-bell:v1'), on: globalThis.__fxAudio.bellOn, pressed: document.querySelector('[data-act="fx-bell"][data-v="on"]')?.getAttribute('aria-pressed') ?? null }));
  check(lsBell.on === true && JSON.parse(lsBell.stored ?? 'null')?.on === true, `Turn chime on: remembered (${lsBell.stored})`);
  n = (await bells()).length;
  const first = await waitBell(n);
  check(!!first && first.ok === true && /^bell\|\d+$/.test(String(first.seed)), `the turn's toll strikes the bell: ${JSON.stringify(first)}`);
  n = (await bells()).length;
  const second = await waitBell(n);
  check(!!second && second.ok === true && second.seed !== first?.seed && second.at - first.at > 9000 && second.at - first.at < 16000, `…and again at the next turn, another strike (${second?.seed}, ${second && first ? second.at - first.at : '?'} ms later)`);
  // Settings → Sound off (the existing row), then the next toll is silent
  const music0 = await page.evaluate(() => globalThis.__fxMusic?.on ?? null);
  await press('fx-sound', 'off');
  const ls = await page.evaluate(() => ({ ffx: localStorage.getItem('ps-ffx:v1'), muted: globalThis.__fxAudio.muted, music: globalThis.__fxMusic?.on ?? null, bell: globalThis.__fxAudio.bellOn }));
  check(ls.muted === true && JSON.parse(ls.ffx ?? 'null')?.muted === true && ls.music === music0 && ls.bell === true, `Sound off: muted, remembered (${ls.ffx}), the music's switch untouched (${music0} → ${ls.music}), the bell's too`);
  n = (await bells()).length;
  const silent = await waitBell(n);
  check(!!silent && silent.ok === false, `a toll while muted does not sound: ${JSON.stringify(silent)}`);
  await press('fx-sound', 'on');
  check(await page.evaluate(() => globalThis.__fxAudio.muted === false), 'Sound on (the same settings row)');
  n = (await bells()).length;
  const back = await waitBell(n);
  check(!!back && back.ok === true, `Sound on again: the next toll sounds (${back?.seed})`);
  // the choice outlives a reload (the demo's fresh-world sweep clears `ps-` keys only), then "Turn chime" Off silences it
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => globalThis.__fxAudio?.__wrapped && globalThis.__wyllsDemo?.modules?.['fx/audio.mjs'], null, { timeout: 30000 });
  check(await page.evaluate(() => globalThis.__fxAudio.bellOn === true && globalThis.__fxAudio.muted === false), 'after a reload the turn bell is still on');
  await page.mouse.click(view.viewport.width / 2, 6);
  await press('fx-bell', 'off');
  const lsOff = await page.evaluate(() => ({ stored: localStorage.getItem('wylls-bell:v1'), on: globalThis.__fxAudio.bellOn, muted: globalThis.__fxAudio.muted }));
  check(lsOff.on === false && JSON.parse(lsOff.stored ?? 'null')?.on === false && lsOff.muted === false, `Turn chime off: remembered (${lsOff.stored}), Sound itself still on`);
  n = (await bells()).length;
  const offToll = await waitBell(n);
  check(!!offToll && offToll.ok === false, `Turn chime off: the next toll does not sound: ${JSON.stringify(offToll)}`);
  // the level: the bundle's own synth, rendered here
  const lv = await page.evaluate(async () => {
    const m = globalThis.__wyllsDemo.modules['fx/audio.mjs'], rows = [];
    for (let i = 1; i <= 20; i++) { const r = await m.render('bell', { seed: `bell|${i}`, sampleRate: 48000 }); let pk = 0; for (const v of r.data) pk = Math.max(pk, Math.abs(v)); rows.push({ seed: `bell|${i}`, data: Array.from(r.data), peak: pk }); }
    return rows;
  });
  const levels = lv.map(r => ({ seed: r.seed, lufs: integratedLufs(r.data, 48000), peakDb: 20 * Math.log10(r.peak) }));
  out.levels = levels.map(x => ({ seed: x.seed, lufs: +x.lufs.toFixed(2), peakDb: +x.peakDb.toFixed(2) }));
  const lo = Math.min(...levels.map(x => x.lufs)), hi = Math.max(...levels.map(x => x.lufs)), pk = Math.max(...levels.map(x => x.peakDb));
  check(lo >= -26 && hi <= -20, `20 strikes: integrated ${lo.toFixed(1)} … ${hi.toFixed(1)} LUFS, inside -23 ±3`);
  check(pk < -1, `sample peak ${pk.toFixed(1)} dBFS (< -1)`);
  check(new Set(levels.map(x => x.lufs.toFixed(2))).size >= 15, 'the strikes differ (variation)');
  const signs = await page.evaluate(() => globalThis.__smokeSigns);
  check(signs <= 1, `signatures: ${signs} (only the load-time Ed25519 test may sign, once)`);
  check(offsite.length === 0, `no request off the site (${offsite.length})`);
  check(problems.length === 0, `no page errors (${problems.slice(0, 3).join(' | ')})`);
} finally { await browser.close(); }
if (opt.json) writeFileSync(opt.json, JSON.stringify({ ...out, fails }, null, 1));
say(fails.length ? `FAIL ${fails.length}` : 'PASS');
process.exit(fails.length ? 1 : 0);
