#!/usr/bin/env node
// test-gaps-17 (#279 world-4 pacing: its deploy changed the demo's world id 4d6221511ed465cc → 069cc3544d03bae2, and every
// player's saved demo world on the Pages site met a build it was not made by). What such a player must get — README
// "Versions": a fresh world, said in one line in the nation picker, and nothing of the old world left in the page's
// storage but the language. smoke-save.mjs checks this, but it joins (signs with the page's test wallet) first, so it runs
// only in the manual key-tests job; PR CI never loaded the page over an old save.
//
// Here the old browser storage is put in place BEFORE the first load (an init script: a save of the real former world id,
// shaped as a LIVE save of 11-29 was — join, relay, nudge — plus the page keys it had: in-game key, guest wallet, the
// welcomed-village note, the march and survey notes), so the page never joins and nothing signs but the load-time
// Ed25519 preflight (counted as smoke.mjs counts it). The bundle is routed at the real Pages host name inside the browser
// (no server, no socket; any other request refused and counted). For each case:
//   - the save is said to be 'old' (or 'corrupt'), the picker shows the one-line note in the page's language, no "season",
//     the note is on screen and nothing covers it (phone and desktop);
//   - the world is new (no village), the picker works: a nation can be picked and the start button shows (not pressed);
//   - the old save, the old in-game key, guest wallet and notes are gone; the language is kept (it wins over the browser's);
//   - nothing signed but the preflight, no private key imported, no request off the site, no page / console / HTTP error,
//     the in-page world answered every read;
//   - a reload: the note is not said again, still a fresh world, nothing old came back.
//
//   node test-gaps-17-save.mjs [--dir dist-pages] [--origin https://r0ze998.github.io] [--prefix /wylls/] [--shots DIR]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';

const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist-pages', import.meta.url).pathname }, origin: { type: 'string', default: 'https://r0ze998.github.io' },
  prefix: { type: 'string', default: '/wylls/' }, shots: { type: 'string' },
} });
const say = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
let oks = 0;
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };
if (opt.shots) mkdirSync(opt.shots, { recursive: true });

// ------------------------------------------------------------------ the bundle at origin + prefix (smoke.mjs routedHost)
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
    const nf = await file('404.html');
    return r.fulfill({ status: 404, contentType: nf ? TYPES['.html'] : 'text/plain', body: nf ? await readFile(nf) : 'not found' });
  };
}
// signatures: the load-time Ed25519 test (seed 0x07, fixed text) counted apart from every other (smoke.mjs)
function countSigns() {
  const S = globalThis.SubtleCrypto?.prototype; if (!S?.sign || !S?.importKey) return;
  const PRE = 'Wylls demo preflight', preKeys = new WeakSet();
  const bytes = d => { try { return d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : null; } catch { return null; } };
  const SEEDS = { 7: 'preflight', 17: 'dev', 34: 'session' };
  const seedOf = d => { const b = bytes(d); if (!b || b.length !== 48) return null; const x = b.subarray(16); return x.every(y => y === x[0]) ? SEEDS[x[0]] ?? null : null; };
  const importKey = S.importKey, generateKey = S.generateKey, sign = S.sign;
  globalThis.__smokeSigns = 0; globalThis.__smokePreflight = 0; globalThis.__smokeOtherKeys = [];
  S.importKey = async function (...a) {
    const k = await importKey.apply(this, a);
    const priv = a[0] === 'pkcs8' || (a[0] === 'jwk' && a[1]?.d != null);
    if (priv) { const seed = a[0] === 'pkcs8' ? seedOf(a[1]) : null; if (seed === 'preflight') preKeys.add(k); else if (!seed) globalThis.__smokeOtherKeys.push(`importKey ${a[0]}`); }
    return k;
  };
  if (generateKey) S.generateKey = function (...a) { globalThis.__smokeOtherKeys.push(`generateKey ${a[0]?.name ?? a[0]}`); return generateKey.apply(this, a); };
  S.sign = function (...a) {
    let txt = null; try { txt = new TextDecoder('utf-8', { fatal: true }).decode(bytes(a[2])); } catch {}
    if (txt === PRE && preKeys.has(a[1])) globalThis.__smokePreflight++; else globalThis.__smokeSigns++;
    return sign.apply(this, a);
  };
}

// ------------------------------------------------------------------ the old browser storage
// The shape of a LIVE save of world 4d6221511ed465cc (verify-pr347, 11-29 08:39Z), with placeholder values: the posts'
// bodies and the in-game key are not real (nothing here is a key of anything; the page must never read them).
const SCOPE = 'localnet:4ZjDxeRE37J6DarUc1s3VZjXjBP325xEboBz7BQ1dCCQ:1';
const OWNER = 'F25s3DdjXdCxYBhh2z8FBusVEMT4b9bGNFVKJi3wFoF4';
const OLD_WORLD = '4d6221511ed465cc';   // the world id before #279 (verify-pr345 D-1, verify-pr347 D-7)
const save = (over = {}) => JSON.stringify({ v: 1, world: OLD_WORLD, w: 55_525, savedAt: 1_795_941_568_804, events: [
  { w: 239, k: 'seen' },
  { w: 1466, k: 'post', m: 'POST', p: '/gw/f/join', b: '{"lastValidBlockHeight":1000,"tx":"AA=="}', r: '27bc42fb' },
  { w: 3034, k: 'post', m: 'POST', p: '/gw/f/relay', b: '{"lastValidBlockHeight":1000,"tx":"AQ=="}', r: 'ff49db80' },
  { w: 15628, k: 'post', m: 'POST', p: '/gw/f/nudge', b: '{"province":[-2,2],"bell":42}', r: '8b9dbe20' },
], ...over });
const pageKeys = lang => ({
  [`ps-fmile:${SCOPE}`]: '{"v":1,"seen":{"first-holding":{"bell":44,"kind":"first-holding","p":-2,"q":2,"site":11,"tier":0}}}',
  'ps-dev-wallet': 'ab'.repeat(32),
  [`ps-fsurvey:${SCOPE}:${OWNER}`]: '{"v":1,"t":{"-2,2":"1f"}}',
  [`wylls-home:v1:${SCOPE}:${OWNER}`]: '{"v":1,"selected":null,"pending":null,"seen":{"p":-2,"q":2,"site":11}}',
  'ps-wallet': 'Dev Wallet (localnet)',
  [`ps-fsession:${SCOPE}:${OWNER}`]: 'cd'.repeat(32),
  [`ps-flanded:${SCOPE}:${OWNER}`]: '["-2,2,11,0"]',
  [`ps-fmarch:${SCOPE}:${OWNER}`]: '[{"id":1}]',
  'ps-fintro:v1': '1',
  'ps-lang': lang,
});
const CASES = [
  { name: 'old world (before #279), desktop EN', lang: 'en', phone: false, save: save(), want: 'old' },
  { name: 'old world (before #279), phone JA', lang: 'ja', phone: true, save: save(), want: 'old' },
  { name: 'old save format, phone EN', lang: 'en', phone: true, save: save({ v: 0 }), want: 'old' },
  { name: 'a damaged save, desktop JA', lang: 'ja', phone: false, save: save().slice(0, 120), want: 'corrupt' },
];
const NOTE = { old: { en: /earlier version of the demo/i, ja: /体験版が新しくなる前/ }, corrupt: { en: /could not be (read|loaded|restored)/i, ja: /読み込めなかった/ } };

const browser = await chromium.launch(muted({ headless: true }));
try {
  // what a first visit with no storage at all writes (the page's fresh guest: the same values in every fresh world)
  const FRESH = await (async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
    await context.route('**/*', router([]));
    const page = await context.newPage();
    await page.goto(`${o}${pre}frontier/index.html`);
    check(await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => true, () => false), 'a first visit with no storage: the nation picker shows');
    const st = await page.evaluate(() => globalThis.__wyllsDemo.save().restore);
    const ls = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
    check(st === 'none' && !ls['wylls-demo-save']?.includes('"post"'), `a first visit with no storage: restore '${st}', the fresh guest writes ${Object.keys(ls).filter(k => k.startsWith('ps-')).length} page keys`);
    await context.close();
    return ls;
  })();
  // an old key "left" = still holding the old value, where a fresh visit does not write that same value
  const leftover = (left, old) => Object.keys(old).filter(k => k !== 'ps-lang' && left[k] === old[k] && FRESH[k] !== old[k]);
  for (const c of CASES) {
    say(`\n[${c.name}] ${o}${pre}`);
    const view = c.phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 800 } };
    // (the browser's own language is the other one: the kept ps-lang must win)
    const context = await browser.newContext({ ...view, locale: c.lang === 'ja' ? 'en-US' : 'ja-JP', timezoneId: 'UTC', serviceWorkers: 'block' });
    const offsite = [], problems = [];
    await context.route('**/*', router(offsite));
    await context.addInitScript(countSigns);
    // the old storage, once: before the page's first script, never again (sessionStorage marks it done for this tab)
    await context.addInitScript(([keys, text]) => {
      if (sessionStorage.getItem('tg17-put')) return;
      sessionStorage.setItem('tg17-put', '1');
      for (const [k, v] of Object.entries(keys)) localStorage.setItem(k, v);
      localStorage.setItem('wylls-demo-save', text);
    }, [pageKeys(c.lang), c.save]);
    const page = await context.newPage();
    page.on('pageerror', e => problems.push(`page error: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
    page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
    // no ?lang= in the address: the language is the one the old storage kept
    await page.goto(`${o}${pre}frontier/index.html`);
    const picker = await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => true, () => false);
    if (!check(picker, 'the nation picker shows (the old storage does not leave the page stuck)')) {
      if (opt.shots) await page.screenshot({ path: `${opt.shots}/save-${c.want}-${c.lang}${c.phone ? '-phone' : ''}-stuck.png` });
      await context.close();
      continue;
    }
    const st = await page.evaluate(() => globalThis.__wyllsDemo.save());
    check(st.restore === c.want, `the save is told '${c.want}' (${st.restore}; this build's world ${st.world}, the save's ${c.want === 'corrupt' ? '(unreadable)' : OLD_WORLD})`);
    check(/^[0-9a-f]{16}$/.test(st.world) && st.world !== OLD_WORLD, `this build has its own world id (${st.world})`);
    const lang = await page.evaluate(() => document.documentElement.lang);
    check(lang === c.lang, `the page speaks the kept language: ${lang} (the browser's is ${c.lang === 'ja' ? 'en' : 'ja'})`);
    const note = page.locator(`[data-demo-restore="${c.want}"]`);
    await note.first().waitFor({ state: 'visible', timeout: 10_000 }).catch(() => {});
    // (fix-loop43: the page opens under its load cover, src/loadcover.mjs — what is under a point is read once it went)
    await page.waitForFunction(() => !document.getElementById('demo-cover'), null, { timeout: 15_000 }).catch(() => {});
    const n = await note.count();
    const text = n ? (await note.first().innerText()).replace(/\s+/g, ' ').trim() : '';
    check(n === 1 && NOTE[c.want][c.lang].test(text), `the picker says so once, in ${c.lang}: "${text}"`);
    check(!/season|シーズン/i.test(text), 'no "season" in the note');
    // on screen and not covered: scrolled to, its centre's topmost element is the note (or inside it)
    if (n) {
      // (small-fixes-1217, D-verify-pr789-6: CI once read a 0×0 box here, the note not laid out yet after the cover went;
      // its box is waited for first, up to 10 s, and a note that never gets one still fails the check below)
      await page.waitForFunction(sel => { const r = document.querySelector(sel)?.getBoundingClientRect(); return !!r && r.width > 0 && r.height > 0; }, `[data-demo-restore="${c.want}"]`, { timeout: 10_000 }).catch(() => {});
      await note.first().scrollIntoViewIfNeeded().catch(() => {});
      const hit = await note.first().evaluate(el => {
        const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 12);
        const top = document.elementFromPoint(x, y);
        return { inView: r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1, mine: !!top && (top === el || el.contains(top)), top: top ? `${top.tagName.toLowerCase()}${top.id ? '#' + top.id : ''}.${[...top.classList].join('.')}` : null, box: [r.left, r.top, r.width, r.height].map(Math.round) };
      });
      check(hit.inView && hit.mine, `the note is on screen and nothing covers it (box ${hit.box.join(',')}, topmost ${hit.top})`);
    }
    if (opt.shots) await page.screenshot({ path: `${opt.shots}/save-${c.want}-${c.lang}${c.phone ? '-phone' : ''}.png` });
    const sum = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
    check(sum.me === null, 'a fresh world: no village of the old save');
    const left = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
    const old = pageKeys(c.lang);
    const kept = leftover(left, old);
    check(kept.length === 0, `nothing of the old page storage is left (${kept.join(', ') || 'none'})`);
    check(left['ps-lang'] === c.lang, `the language is kept (ps-lang ${left['ps-lang']})`);
    check(!Object.keys(left).some(k => k.startsWith('wylls-home:')), 'the old welcomed-village note is gone (a new first village is welcomed again)');
    let s1 = null; try { s1 = JSON.parse(left['wylls-demo-save'] ?? 'null'); } catch { s1 = 'unreadable'; }
    check(s1 === null || (s1?.world === st.world && !(s1.events ?? []).some(e => e.k === 'post')), `the old save is gone (now ${s1 === null ? 'none' : `world ${s1?.world}, ${(s1?.events ?? []).length} inputs, no order`})`);
    // the picker works: pick a nation, the start button shows (never pressed)
    await page.locator('[data-act="pick-faction"]').nth(2).click();
    const go = page.locator('[data-stable="join-go"]:not([disabled])').first();
    check(await go.waitFor({ state: 'visible', timeout: 20_000 }).then(() => true, () => false), 'a nation picked: the start button shows (not pressed)');
    const signs1 = await page.evaluate(() => [globalThis.__smokeSigns ?? 0, globalThis.__smokePreflight ?? 0, globalThis.__smokeOtherKeys ?? []]);
    check(signs1[0] === 0 && signs1[1] <= 1 && signs1[2].length === 0, `first load: nothing signed but the load-time preflight (other ${signs1[0]}, preflight ${signs1[1]}, keys ${signs1[2].join(',') || 'none'})`);
    // reload: said once, still fresh, nothing old back
    await page.reload();
    await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 30_000 });
    await sleep(500);
    const st2 = await page.evaluate(() => globalThis.__wyllsDemo.save());
    const n2 = await page.locator('[data-demo-restore]').count();
    check(n2 === 0 && ['none', 'resume'].includes(st2.restore), `a reload: no note again (${n2}), the save is '${st2.restore}'`);
    const sum2 = await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary());
    const left2 = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
    const back = leftover(left2, old);
    check(sum2.me === null && back.length === 0, `a reload: still a fresh world, nothing old came back (${back.join(', ') || 'none'})`);
    // the whole case: key-free and on the site
    const signs = await page.evaluate(() => [globalThis.__smokeSigns ?? 0, globalThis.__smokePreflight ?? 0, globalThis.__smokeOtherKeys ?? []]);
    check(signs[0] === 0 && signs[1] <= 1 && signs[2].length === 0, `after the reload: nothing signed but the load-time preflight (other ${signs[0]}, preflight ${signs[1]}, keys ${signs[2].join(',') || 'none'})`);
    const log = await page.evaluate(() => ({ blocked: globalThis.__wyllsDemo.log.blocked, errors: globalThis.__wyllsDemo.log.errors }));
    check(offsite.length === 0 && log.blocked.length === 0, `no request off the site, no non-GET (${[...offsite, ...log.blocked].slice(0, 3).join(' ')})`);
    check(log.errors.length === 0, `the in-page world answered every read (${log.errors.slice(0, 3).join(' | ')})`);
    check(problems.length === 0, `no page / console / HTTP error${problems.length ? `: ${[...new Set(problems)].slice(0, 4).join(' | ')}` : ''}`);
    await context.close();
  }
} finally {
  await browser.close();
}
say(fails.length ? `\n${fails.length} FAIL, ${oks} ok` : `\nall old-save checks passed (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
