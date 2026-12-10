#!/usr/bin/env node
// char-motion (owner r0ze 2026-12-11 00:16, Phase 1): the characters' procedural motion in the built demo (headless
// Chromium, MUTED: --mute-audio and the game's own sound off; the Pages host name routed in the browser as
// village-life-check.mjs does: no socket, no port, no network).
//
//   --mode identity  OFF = main: the same map crops, byte for byte, at frozen clocks (performance.now, Date.now and the
//                    effects clock all held), at 3 views (home, the board sample "athome", the march sample "sealed"),
//                    between --base (main's dist) and --dir with the switch off (?charmotion=off) and with no switch.
//                    A control pair (base vs base) first: if main is not repeatable the comparison says so.
//   --mode stills    switch OFF vs ON stills for idle / march / build / train / farm / victory (the ?fx= board samples:
//                    labelled as a demo on screen), and --clips: frame runs of each, stepped on the effects clock
//                    (15 fps; ffmpeg makes the mp4 if --mp4 and it is installed).
//   --mode perf      frame time p95 of the map's draw, ON vs OFF, paired, on the sample board at the near view.
//   --mode reduced   reduced motion (emulated) and Effects off with the switch ON: two stills a second apart identical
//                    and the same as OFF.
//
//   node char-motion-check.mjs --mode identity --base dist-base [--sizes 1440x900,390x844] [--lang en]
//   node char-motion-check.mjs --mode stills --out DIR [--clips] [--mp4] [--sizes 1440x900] [--lang ja]
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { TYPES } from './serve.mjs';
import { muted } from '../../scripts/browser/muted.mjs';
const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: new URL('dist', import.meta.url).pathname }, base: { type: 'string' }, out: { type: 'string' },
  mode: { type: 'string', default: 'stills' }, sizes: { type: 'string', default: '1440x900' }, lang: { type: 'string', default: 'en' },
  clips: { type: 'boolean', default: false }, mp4: { type: 'boolean', default: false }, 'clip-secs': { type: 'string', default: '6' },
  nation: { type: 'string', default: '1' }, turns: { type: 'string', default: '6' }, zoom: { type: 'string' }, samples: { type: 'string' }, runs: { type: 'string', default: '5' },
  dpr: { type: 'string' }, qs: { type: 'string', default: '' }, dust: { type: 'string', default: 'approved' },
} });
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = [];
const check = (ok, what) => { say(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
const pre = '/wylls/', base = `https://r0ze998.github.io${pre}`, hostOrigin = new URL(base).origin;
const router = dir => async r => {
  const u = new URL(r.request().url());
  if (u.origin !== hostOrigin) return r.abort('blockedbyclient');
  const root = resolve(dir) + sep;
  let rel = u.pathname.startsWith(pre) ? decodeURIComponent(u.pathname.slice(pre.length)) : null;
  if (rel !== null && (rel === '' || rel.endsWith('/'))) rel += 'index.html';
  const full = rel === null ? null : normalize(join(root, rel));
  if (full && full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
  return r.fulfill({ status: 404, body: 'not found' });
};
const browser = await chromium.launch(muted({ headless: true }));
const sha = b => createHash('sha256').update(b).digest('hex').slice(0, 16);

/** One page of the demo, joined, at its home village. `qs` extra address; `size` "WxH". */
async function open(dir, size, qs, { lang = opt.lang } = {}) {
  const [width, height] = size.split('x').map(Number), phone = width < 600;
  const dpr = Number(opt.dpr ?? (phone ? 3 : 2));
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, isMobile: phone, hasTouch: phone, locale: lang === 'ja' ? 'ja-JP' : 'en-US', timezoneId: 'UTC', serviceWorkers: 'block' });
  await context.addInitScript(() => {
    try { localStorage.setItem('ps-ffx:v1', JSON.stringify({ v: 1, muted: true })); } catch { /* no storage */ }
    // (the capture's clocks: performance.now and Date.now held at a value while __cmHold is set)
    const pn = performance.now.bind(performance), dn = Date.now;
    globalThis.__cmHold = null;
    // (Date.now is held where it stood when the hold began — never moved: the demo's world runs on it)
    let dHeld = null;
    performance.now = () => (globalThis.__cmHold ? globalThis.__cmHold.p : pn());
    Date.now = () => { if (!globalThis.__cmHold) { dHeld = null; return dn(); } return (dHeld ??= dn()); };
  });
  await context.route('**/*', router(dir));
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('response', r => { if (r.status() >= 400) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.goto(base + `frontier/index.html?lang=${lang}&fx=${qs}`);
  await page.locator('[data-act="pick-faction"]').first().waitFor({ state: 'visible', timeout: 60_000 });
  await page.locator('[data-act="pick-faction"]').nth(Number(opt.nation)).click();
  await page.locator('[data-stable="join-go"]:not([disabled])').first().click({ timeout: 30_000 });
  for (let i = 0; i < 120; i++) { await sleep(250); if (await page.evaluate(async () => (await globalThis.__wyllsDemo.world()).summary().me != null)) break; }
  for (let t = 0; t < Number(opt.turns); t++) await page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
  await sleep(2500);
  for (let i = 0; i < 6; i++) { const b = page.locator('[data-act="feed-dismiss"]:visible, [data-act="drawer-close"]:visible, [data-act="hand-close"]:visible').first(); if (!(await b.count())) break; await b.click({ timeout: 2000 }).catch(() => {}); await sleep(300); }
  await page.getByRole('button', { name: /^(Fold|たたむ)$/ }).first().click({ timeout: 2000 }).catch(() => {});
  const home = await page.evaluate(async () => {
    const v = (await globalThis.__wyllsDemo.world()).summary().me?.village, own = globalThis.__wyllsMap?.source?.()?.own?.[0];
    if (!v) return null;
    const h = globalThis.__wyllsDemo.modules['fgeo.mjs'].tileHex(v[0], v[1], Number.isInteger(own?.tile) ? own.tile : v[2]);
    return h ? { q: h.q, r: h.r } : null;
  });
  const zoom = Number(opt.zoom ?? (phone ? 1.4 : 1.9));
  const fly = async (dq = 0, dr = 0, z = zoom) => { await page.evaluate(([q, r, z]) => { const w = globalThis.__wyllsDemo.modules['../map.mjs'].project(q, r); globalThis.__wyllsMap.setView({ x: w.x, y: w.y, zoom: z }, { ms: 0 }); }, [home.q + dq, home.r + dr, z]); await sleep(1200); };
  await fly();
  const cropBox = { x: Math.max(0, width / 2 - Math.min(360, width / 2)), y: Math.max(0, height / 2 - Math.min(230, height / 2 - 60)), width: Math.min(720, width), height: Math.min(460, height - 120) };
  return { page, context, problems, home, fly, width, height, phone, cropBox };
}
/** Hold every clock (performance.now, Date.now, and the effects clock at `fxt`), repaint, wait, shoot the crop. */
async function frozenShot(s, fxt, path = null) {
  await s.page.evaluate(([fxt]) => {
    globalThis.__cmHold = { p: 987654.321 };
    globalThis.__fx?.seek?.(fxt);
    globalThis.__wyllsMap?.invalidate?.();
  }, [fxt]);
  await sleep(450);
  await s.page.evaluate(() => globalThis.__wyllsMap?.invalidate?.());
  await sleep(350);
  const buf = await s.page.screenshot({ clip: s.cropBox, ...(path ? { path } : {}) });
  return buf;
}
const release = s => s.page.evaluate(() => { globalThis.__cmHold = null; });

// ------------------------------------------------------------------ identity: OFF = main, byte for byte
async function identity() {
  if (!opt.base) throw new Error('--base <main dist> needed');
  const views = [['home', null, 2.0], ['athome', 'athome', 2.6], ['sealed', 'sealed', 3.3]];
  for (const size of opt.sizes.split(',')) {
    const run = async (dir, qs) => {
      const s = await open(dir, size, qs);
      const out = {};
      for (const [name, sample, t] of views) {
        if (sample) await s.page.evaluate(n => globalThis.__fx.play(n), sample); else await s.page.evaluate(() => globalThis.__fx.play([]));
        await sleep(900);
        const b = await frozenShot(s, t, opt.out ? `${opt.out}/identity-${name}-${size}-${dir.split('/').pop()}${qs ? '-' + qs.replace(/[^a-z]/g, '') : ''}.png` : null);
        out[name] = sha(b);
        await release(s);
      }
      const probs = s.problems.slice(); await s.context.close();
      return { out, probs };
    };
    const a = await run(opt.base, ''), a2 = await run(opt.base, '');
    const control = JSON.stringify(a.out) === JSON.stringify(a2.out);
    check(control, `${size}: control — main twice gives the same crops (${JSON.stringify(a.out)} vs ${JSON.stringify(a2.out)})`);
    for (const qs of ['&charmotion=off', '']) {
      const b = await run(opt.dir, qs);
      for (const [name] of views) check(b.out[name] === a.out[name], `${size} ${name}: branch ${qs || '(no switch)'} = main (${b.out[name]} vs ${a.out[name]})`);
      check(b.probs.length === 0, `${size}: no console / page / HTTP error (${b.probs.slice(0, 2).join(' | ')})`);
    }
    // and ON differs (the motion is there)
    const c = await run(opt.dir, '&charmotion=on');
    check(c.out.athome !== a.out.athome, `${size}: ON differs from main on the athome board (${c.out.athome})`);
  }
}

// ------------------------------------------------------------------ painters: OFF = main, pixel for pixel, at frozen clocks
// The full page is not repeatable run to run (main against main differs: the demo world runs on the wall clock), so the
// proof is drawn at the painters: ONE page imports the shared painters twice — from main's built tree (--base) and from
// this branch's (--dir), with no hook installed (the switch off) — and paints the same figures with real sheets onto
// real canvases at the same frozen clock (performance.now and the effects clock), at device scale 1 and 2. The canvases'
// pixels must be equal. Three views: standing hosts (+ a rider, a ghost forming up, a fighter's lunge, a pennon),
// the march (paintMarcher: the leader and the file; a walking board token), the leader standing by its village.
async function painters() {
  if (!opt.base) throw new Error('--base <main dist> needed');
  const context = await browser.newContext({ viewport: { width: 800, height: 600 }, serviceWorkers: 'block' });
  await context.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (u.origin !== hostOrigin) return r.abort('blockedbyclient');
    if (u.pathname === `${pre}cm.html`) return r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta charset=utf-8><body></body>' });
    for (const [k, d] of [['main/', opt.base], ['branch/', opt.dir]]) if (u.pathname.startsWith(pre + k)) {
      const root = resolve(d) + sep, full = normalize(join(root, decodeURIComponent(u.pathname.slice(pre.length + k.length))));
      if (full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
    }
    return r.fulfill({ status: 404, body: 'not found' });
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push(e.message));
  await page.goto(`${base}cm.html`);
  const res = await page.evaluate(async () => {
    const T = 7.3, P = 444444.4;
    globalThis.__fxNow = () => T; performance.now = () => P;
    const load = async tree => ({
      units: await import(`/wylls/${tree}/frontier/people/units.mjs`), marcher: await import(`/wylls/${tree}/frontier/map/marcher.mjs`),
      onboard: await import(`/wylls/${tree}/frontier/people/onboard.mjs`), data: await import(`/wylls/${tree}/frontier/leader-motion-data.mjs`),
      hook: tree === 'branch' ? await import(`/wylls/${tree}/frontier/people/charmotion-hook.mjs`) : null,
      vl: await import(`/wylls/${tree}/frontier/map/villagelife.mjs`),
    });
    const M = { main: await load('main'), branch: await load('branch') };
    if (M.branch.hook.charMotion() !== null) return { error: 'the hook is installed' };
    const key = M.main.data.MOTION_LEADERS[1].key;
    // (village life takes the motion level from its caller: the level forced on that tree's fx/motion, else full)
    const mots = { main: await import('/wylls/main/frontier/fx/motion.mjs'), branch: await import('/wylls/branch/frontier/fx/motion.mjs') };
    const mot0 = m => (m === M.main ? mots.main : mots.branch).motion();
    const hosts = [
      { x: 120, y: 160, faction: 1, kind: 'spearman', face: 1, own: true, phase: 0.37, p: 0, q: 0, tile: 5, troops: 400 },
      { x: 260, y: 160, faction: 2, kind: 'knight', face: -1, phase: 0.81, p: 0, q: 0, tile: 6, troops: 300, pennon: true },
      { x: 400, y: 160, faction: 1, kind: 'pikeman', face: 1, own: true, ghost: true, alpha: 0.5, phase: 0.12, p: 0, q: 0, tile: 7 },
      { x: 540, y: 160, faction: 3, kind: 'archer', face: 1, lunge: 0.6, phase: 0.5, p: 0, q: 0, tile: 8 },
      { x: 680, y: 160, faction: 4, kind: 'horseman', face: -1, phase: 0.66, p: 0, q: 0, tile: 9 },
    ];
    const views = {
      hosts: (m, g) => { let ok = true; for (const t of hosts) { m.units.paintToken(g, { ...t }, { s: 70, k: 1, t: P / 1000, label: true }); } return ok; },
      march: (m, g) => { let ok = true; for (const sp of [{ x: 200, y: 300, face: 1, kind: 'lead', i: 0 }, { x: 330, y: 300, face: 1, kind: 'mini', i: 0 }, { x: 430, y: 300, face: -1, kind: 'mini', i: 1 }]) ok = m.marcher.paintMarcher(g, sp, { zoom: 1.6, faction: 1, unit: 0, now: T * 1000 }) && ok; m.units.paintToken(g, { x: 600, y: 300, faction: 1, kind: 'scout', walking: true, face: 1, phase: 0.2, own: true }, { s: 70, k: 1, t: P / 1000, label: false }); return ok; },
      village: (m, g) => { const R = 44, SQ = Math.sqrt(3), FL = 0.76, tiles = []; for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) tiles.push({ q, r, x: SQ * R * (q + r / 2), y: R * 1.5 * r * FL, name: 'plains', cloud: false, lv: 3, fog: 'clear', p: 0, pq: 0, idx: (q + 50) * 100 + (r + 50), ...(q === 0 && r === 0 ? { site: 0, state: 1, owner: 1, tier: 2, hero: true } : {}) }); g.save(); g.translate(400, 300); m.vl.paintVillageLife(g, { t: T, zoom: 1, px: 1, mode: mot0(m), tiles, view: { x: 0, y: 0, zoom: 1 }, size: { width: 800, height: 600 }, invalidate() {} }); g.restore(); return true; },
      leader: (m, g) => m.onboard.paintCharacter(g, { x: 300, y: 420, character: { id: 'cm-own', key, own: true, share: 1, at: null }, faction: 1, alpha: 1 }, { s: 70, t: P / 1000 }),
    };
    // the sheets: draw until every tree's painters say their art is here (or 6 s)
    // (the leader fades in over 0.3 s from the first frame its sheet is here: the warm-up runs a second earlier on the clock)
    const sheets = async () => { globalThis.__fxNow = () => T - 1; for (let i = 0; i < 80; i++) { let ok = true; for (const tree of ['main', 'branch']) for (const v of ['march', 'leader']) for (const dpr of [1, 2]) { const g = document.createElement('canvas').getContext('2d'); g.canvas.width = 800 * dpr; g.canvas.height = 600 * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); ok = views[v](M[tree], g) !== false && ok; } if (ok) break; await new Promise(r => setTimeout(r, 100)); } await new Promise(r => setTimeout(r, 1500)); globalThis.__fxNow = () => T; };
    await sheets();
    const hash = async c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const h = await crypto.subtle.digest('SHA-256', d); let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return [...new Uint8Array(h)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('') + `/${n}px`; };
    const out = {};
    for (const dpr of [1, 2]) for (const [name, fn] of Object.entries(views)) {
      const pair = {};
      for (const tree of ['main', 'branch']) { const c = document.createElement('canvas'); c.width = 800 * dpr; c.height = 600 * dpr; const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); fn(M[tree], g); pair[tree] = await hash(c); if (dpr === 2) globalThis[`__cm_${name}_${tree}`] = c.toDataURL('image/png'); }
      out[`${name}@${dpr}x`] = pair;
    }
    // controls: the motion installed on the branch's tree — full motion differs from main; reduced motion is main again
    const cmm = await import('/wylls/branch/frontier/people/charmotion.mjs'), mot = await import('/wylls/branch/frontier/fx/motion.mjs'), motMain = await import('/wylls/main/frontier/fx/motion.mjs');
    M.branch.hook.setCharMotion(cmm.charMotionApi); M.branch.vl.setVillageLifeMotion(() => true);
    for (const lv of ['full', 'reduced', 'off']) {
      mot.forceMotion(lv); motMain.forceMotion(lv);
      for (const [name, fn] of Object.entries(views)) {
        const pair = {};
        for (const tree of ['main', 'branch']) { const c = document.createElement('canvas'); c.width = 800; c.height = 600; fn(M[tree], c.getContext('2d')); pair[tree] = await hash(c); if (lv === 'full' && tree === 'branch') globalThis[`__cm_${name}_on`] = c.toDataURL('image/png'); }
        out[`${name}@1x ${lv}`] = { ...pair, want: lv === 'full' ? 'differs' : 'same' };
      }
    }
    mot.forceMotion(null); motMain.forceMotion(null); M.branch.hook.setCharMotion(null); M.branch.vl.setVillageLifeMotion(null);
    return out;
  });
  if (res.error) { check(false, res.error); }
  else for (const [k, v] of Object.entries(res)) {
    if (v.want === 'differs') check(v.main !== v.branch, `painters ${k}: motion installed, full motion: differs from main (${v.branch} vs ${v.main})`);
    else if (v.want === 'same') check(v.main === v.branch, `painters ${k}: motion installed but ${k.split(' ')[1]}: = main (${v.branch} vs ${v.main})`);
    else check(v.main === v.branch && !/\/0px$/.test(v.main), `painters ${k}: branch (switch off) = main (${v.branch} vs ${v.main})`);
  }
  if (opt.out) for (const name of ['hosts', 'march', 'village', 'leader']) for (const tree of ['main', 'branch', 'on']) {
    const url = await page.evaluate(k => globalThis[k], `__cm_${name}_${tree}`);
    if (url) writeFileSync(`${opt.out}/painters-${name}-${tree}.png`, Buffer.from(url.split(',')[1], 'base64'));
  }
  check(problems.length === 0, `painters: no page error (${problems.slice(0, 2).join(' | ')})`);
  await context.close();
}

// ------------------------------------------------------------------ travelers and caravans: page markers in real time
// The travelers' markers (demo/src/travelhud.mjs) and the caravans' carts (economyfx.mjs) are page elements moved over the
// map; their motion is CSS / a jolt on the glide, on the real clock. OFF = the motion taken away on the same page.
async function live() {
  if (!opt.out) throw new Error('--out DIR needed');
  mkdirSync(opt.out, { recursive: true });
  const size = opt.sizes.split(',')[0], s = await open(opt.dir, size, '&charmotion=on&tileweather=off'), tag = `${size}-${opt.lang}`;
  for (const [name, sel] of [['travelers', '.demo-trav'], ['caravans', '[data-caravan]']]) {
    if (opt.samples && !opt.samples.split(',').includes(name)) continue;
    // find one on the map: zoom out, take the first marker on screen, fly to it
    await s.page.evaluate(() => { const v = globalThis.__wyllsMap.cam.view; globalThis.__wyllsMap.setView({ x: v.x, y: v.y, zoom: 0.7 }, { ms: 0 }); });
    await sleep(2500);
    const box = await s.page.evaluate(q => { const el = [...document.querySelectorAll(q)].find(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top > 140 && r.bottom < innerHeight - 120; }); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: el._w ?? null }; }, sel);
    if (!box) { say(`${name}: none on the map at this turn — no clip`); continue; }
    await s.page.evaluate(([x, y]) => { const m = globalThis.__wyllsMap, v = m.cam.view, z = v.zoom; m.setView({ x: v.x + (x - innerWidth / 2) / z, y: v.y + (y - innerHeight / 2) / z, zoom: 1.8 }, { ms: 0 }); }, [box.x, box.y]);
    await sleep(2500);
    s.cropBox = { x: Math.max(0, s.width / 2 - 200), y: Math.max(0, s.height / 2 - 130), width: 400, height: 260 };
    for (const on of [false, true]) {
      await s.page.evaluate(b => globalThis.__wyllsCharMotion.enable(b), on);
      const d = `${opt.out}/frames-${name}-${tag}-${on ? 'ON' : 'OFF'}`; mkdirSync(d, { recursive: true });
      // (a caravan glides after a turn: the turn is skipped at the start of each run)
      if (name === 'caravans') await s.page.evaluate(() => globalThis.__wyllsDemo.skip(12_000));
      const t0 = Date.now();
      // (the crop follows the marker: it walks / glides)
      const follow = async () => { const b = await s.page.evaluate(q => { const el = [...document.querySelectorAll(q)].find(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top > 0 && r.bottom < innerHeight; }); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel); if (b) s.cropBox = { x: Math.round(Math.max(0, Math.min(s.width - 300, b.x - 150))), y: Math.round(Math.max(0, Math.min(s.height - 200, b.y - 120))), width: 300, height: 200 }; };
      for (let i = 0; i < 60; i++) { await follow(); await s.page.screenshot({ clip: s.cropBox, path: `${d}/${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 88 }); const due = t0 + (i + 1) * 100; if (Date.now() < due) await sleep(due - Date.now()); }
    }
    const L = `${opt.out}/frames-${name}-${tag}-OFF`, Rr = `${opt.out}/frames-${name}-${tag}-ON`, mp4 = `${opt.out}/${name}-${tag}-OFF-vs-ON.mp4`;
    try {
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '10', '-i', `${L}/%03d.jpg`, '-framerate', '10', '-i', `${Rr}/%03d.jpg`, '-filter_complex', '[0][1]hstack', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', mp4]);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${L}/020.jpg`, '-i', `${Rr}/020.jpg`, '-filter_complex', '[0][1]hstack', `${opt.out}/${name}-${tag}-OFF-vs-ON-frame20.jpg`]);
      rmSync(L, { recursive: true, force: true }); rmSync(Rr, { recursive: true, force: true }); say(`clip ${mp4}`);
    } catch (e) { say(`ffmpeg: ${e.message}`); }
    await s.page.evaluate(() => globalThis.__wyllsCharMotion.enable(true));
    const attr = await s.page.evaluate(() => [document.documentElement.getAttribute('data-charmotion'), [...document.querySelectorAll('.demo-trav')].map(e => e.dataset.cmWalk ?? '-').join('')]);
    say(`${name}: root ${attr[0]}, travelers' walk flags ${attr[1]}`);
  }
  check(s.problems.length === 0, `${tag} live: no console / page / HTTP error (${s.problems.slice(0, 2).join(' | ')})`);
  await s.context.close();
}

// ------------------------------------------------------------------ figures alone: the real painters on plain ground
// A magnified OFF | ON clip of every motion, drawn by this branch's built painters (real sheets) with the effects clock
// stepped at 15 fps: row 1 standing hosts + the leader, row 2 the march (leader + file) and a walking token, row 3 a
// host forming up (drill), a victory (two hosts + the leader hop; the victory is noted at 1.0 s), the work painter (a
// builder at a plot under way, farmers on a finished farm and a field). OFF = the hook removed (the painters' old path).
async function figures() {
  if (!opt.out) throw new Error('--out DIR needed');
  const context = await browser.newContext({ viewport: { width: 900, height: 700 }, serviceWorkers: 'block' });
  await context.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (u.origin !== hostOrigin) return r.abort('blockedbyclient');
    if (u.pathname === `${pre}cm.html`) return r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><meta charset=utf-8><body></body>' });
    const root = resolve(opt.dir) + sep, full = normalize(join(root, decodeURIComponent(u.pathname.slice(pre.length))));
    if (full.startsWith(root) && (await stat(full).catch(() => null))?.isFile()) return r.fulfill({ status: 200, contentType: TYPES[extname(full)] ?? 'application/octet-stream', body: await readFile(full) });
    return r.fulfill({ status: 404, body: 'not found' });
  });
  const page = await context.newPage();
  const problems = []; page.on('pageerror', e => problems.push(e.message));
  await page.goto(`${base}cm.html`);
  await page.evaluate(d => { globalThis.__cmDustPreset = d; }, opt.dust);
  await page.evaluate(async () => {
    const P = 555555.5; let T = 0;
    globalThis.__fxNow = () => T; performance.now = () => P + T * 1000;
    const units = await import('/wylls/frontier/people/units.mjs'), marcher = await import('/wylls/frontier/map/marcher.mjs');
    const onboard = await import('/wylls/frontier/people/onboard.mjs'), data = await import('/wylls/frontier/leader-motion-data.mjs');
    const hook = await import('/wylls/frontier/people/charmotion-hook.mjs'), cm = await import('/wylls/frontier/people/charmotion.mjs');
    const key = data.MOTION_LEADERS[1].key, W = 900, H = 640, S = 48;
    const scene = (g, on) => {
      g.fillStyle = '#7fa65a'; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(0,0,0,.08)'; for (let y = 0; y < H; y += 213) g.fillRect(0, y, W, 2);
      hook.setCharMotion(on ? cm.charMotionApi : null);
      g.save(); g.scale(1.8, 1.8);
      // row 1: standing hosts and the leader
      for (const [i, k] of [['spearman', 0.13], ['knight', 0.58], ['pikeman', 0.81]].entries()) units.paintToken(g, { x: 60 + i * 95, y: 100, faction: 1, kind: k[0], face: i === 1 ? -1 : 1, own: true, phase: k[1], p: 0, q: 0, tile: 1 }, { s: S, k: 1, t: P / 1000 + T, label: false });
      onboard.paintCharacter(g, { x: 400, y: 108, character: { id: 'fig-own', key, own: true, share: 1, at: null }, faction: 1, alpha: 1 }, { s: S, t: P / 1000 + T });
      // row 2: the march (in place) and a walking token
      for (const sp of [{ x: 90, y: 222, face: 1, kind: 'lead', i: 0 }, { x: 180, y: 222, face: 1, kind: 'mini', i: 0 }, { x: 245, y: 222, face: 1, kind: 'mini', i: 1 }]) marcher.paintMarcher(g, sp, { zoom: 0.9, faction: 1, unit: 0, now: T * 1000 });
      units.paintToken(g, { x: 380, y: 222, faction: 2, kind: 'scout', walking: true, face: -1, phase: 0.2, own: false }, { s: S, k: 1, t: P / 1000 + T, label: false });
      // row 3: drill, victory, work
      units.paintToken(g, { x: 45, y: 340, faction: 1, kind: 'spearman', ghost: true, alpha: 0.85, face: 1, own: true, phase: 0.3, p: 0, q: 0, tile: 2 }, { s: S, k: 1, t: P / 1000 + T, label: false });
      for (const [i, k] of ['spearman', 'archer'].entries()) units.paintToken(g, { x: 115 + i * 60, y: 340, faction: 1, kind: k, face: 1, own: true, phase: 0.4 + i * 0.3, p: 0, q: 0, tile: 10 }, { s: S, k: 1, t: P / 1000 + T, label: false });
      onboard.paintCharacter(g, { x: 235, y: 345, character: { id: 'fig-win', key, own: true, share: 0.7, at: null, place: { p: 0, q: 0, tile: 10 } }, faction: 1, alpha: 1 }, { s: S, t: P / 1000 + T });
      if (on) cm.paintVillageWork(g, { t: T, zoom: 1.6, px: 1 / 1.6, mode: 'full', tiles: [{ p: 0, pq: 0, idx: 20, q: 9, r: 0, x: 320, y: 330 }, { p: 0, pq: 0, idx: 21, q: 10, r: 0, x: 430, y: 330 }], work: { p: 0, q: 0, tile: 99, queue: [], plots: [{ p: 0, q: 0, tile: 20, item: 1, copies: [9e9] }, { p: 0, q: 0, tile: 21, item: 0, copies: [1] }] }, chainNow: 1000, fields: [], view: null, size: null, harvestAt: 5.5 });
      g.restore();
      hook.setCharMotion(null);
    };
    cm.setDustPreset(globalThis.__cmDustPreset ?? 'approved');
    cm.clearVictories(); cm.noteVictory({ p: 0, q: 0, tile: 10, faction: 1, at: 1.0 });
    // warm the sheets (the leaders fade in over 0.3 s from their first frame)
    for (let i = 0; i < 60; i++) { T = -1 + i * 0.02; const c = document.createElement('canvas'); c.width = W; c.height = H; scene(c.getContext('2d'), true); scene(c.getContext('2d'), false); await new Promise(r => setTimeout(r, 60)); }
    globalThis.__figFrame = async t => {
      T = t;
      const out = document.createElement('canvas'); out.width = W * 2 + 12; out.height = H; const o = out.getContext('2d');
      o.fillStyle = '#20160c'; o.fillRect(0, 0, out.width, out.height);
      for (const [j, on] of [[0, false], [1, true]]) { const c = document.createElement('canvas'); c.width = W; c.height = H; scene(c.getContext('2d'), on); o.drawImage(c, j * (W + 12), 0); }
      return out.toDataURL('image/jpeg', 0.9);
    };
  });
  const sfx = opt.dust === 'large' ? '-DUST-LARGE' : '';
  const d = `${opt.out}/frames-figures${sfx}`; mkdirSync(d, { recursive: true });
  const fps = 15, n = Math.round(Number(opt['clip-secs']) * fps);
  for (let i = 0; i < n; i++) {
    const url = await page.evaluate(t => globalThis.__figFrame(t), i / fps);
    writeFileSync(`${d}/${String(i).padStart(3, '0')}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
    if ([12, 15, 20, 24, 30, 87].includes(i)) writeFileSync(`${opt.out}/figures${sfx}-OFF-vs-ON-t${(i / fps).toFixed(2)}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
  }
  if (opt.mp4) {
    const mp4 = `${opt.out}/figures${sfx}-OFF-vs-ON.mp4`;
    try { execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${d}/%03d.jpg`, '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-crf', '22', mp4]); rmSync(d, { recursive: true, force: true }); say(`clip ${mp4}`); } catch (e) { say(`ffmpeg: ${e.message}`); }
  }
  check(problems.length === 0, `figures: no page error (${problems.slice(0, 2).join(' | ')})`);
  await context.close();
}

// ------------------------------------------------------------------ stills and clips: OFF vs ON
const SHOTS = [
  // [name, sample(s), still times, what, victory stand-in]
  ['idle', 'afield', [1.0, 2.6, 4.1, 6.3], 'the leader at the head of its host three tiles out, a scout the other way'],
  ['home', 'athome', [1.0, 2.6, 4.1], 'the leader by its village and standard'],
  ['march', 'leave', [0.9, 1.5, 2.1, 2.7], 'the leader walks out with its column; the column sets off'],
  ['build', 'scaffolds', [0.8, 2.1, 3.4], 'a scaffold under way'],
  ['train', 'ghost', [0.6, 1.3, 1.9], 'a host forming up (Muster / Train)'],
  ['farm', 'sheaves', [1.0, 2.2, 3.4], 'grown fields'],
  ['harvest', 'harvest-fields', [0.9, 1.6, 2.4], 'a Harvest: the farmers cheer'],
  ['victory', 'afield', [0.55, 0.75, 0.95, 1.6], 'a victory on the host’s tile (STAND-IN trigger: the record’s battle is not in the sample)', true],
  // (char-motion B, owner 00:58 Q-CM-5 a / Q-CM-7 a)
  ['road', 'sealed', [1.0, 1.3, 1.6], 'the own sealed march on its road: the leader and the file walk it with their dust'],
  ['battle', 'battle', [1.6, 2.0, 6.0, 6.3, 6.6], 'a battle the viewer wins: dust as the lines deploy, the winners cheer after the losses'],
  ['villagers', 'athome', [1.0, 1.5, 2.0], 'village life (?villagelife=on): villagers bob as they walk, sway as they stand; carts jolt'],
];async function stills() {
  if (!opt.out) throw new Error('--out DIR needed');
  mkdirSync(opt.out, { recursive: true });
  const only = opt.samples ? new Set(opt.samples.split(',')) : null;
  for (const size of opt.sizes.split(',')) {
    // ONE page with the switch on; OFF is the same page with the motion taken away (enable(false): the hook is null, the
    // painters' old path — the identity mode proves that path is main's), so both halves of a pair are the same frame
    const s = await open(opt.dir, size, `&charmotion=on&tileweather=off${opt.qs}`);
    const tag = `${size}-${opt.lang}`;
    // (the evidence's crop: tighter round the subject than the identity crop)
    s.cropBox = { x: Math.max(0, s.width / 2 - Math.min(270, s.width / 2)), y: Math.max(0, s.height / 2 - Math.min(170, s.height / 2 - 40)), width: Math.min(540, s.width), height: Math.min(340, s.height - 80) };
    const zoom = Number(opt.zoom ?? (s.phone ? 2.0 : 2.7));
    for (const [name, sample, times, , stand] of SHOTS) {
      if (only && !only.has(name)) continue;
      await s.page.evaluate(n => { globalThis.__fx.play(n.split(',')); }, sample);
      await sleep(1100);
      // the subject in the middle of the view: a host, the leader, the scaffold, a field
      const at = await s.page.evaluate(([name]) => {
        const toks = globalThis.__wyllsMap?.art?.tokens ?? [], R = globalThis.__wyllsDemo.modules['../map.mjs'].RADIUS ?? 44;
        const ch = toks.find(k => k.character), host = toks.find(k => !k.character && k.own && !k.ghost), ghost = toks.find(k => k.ghost);
        const hero = (globalThis.__wyllsMap?.art?.tiles ?? []).find(t => t.hero), fields = globalThis.__wyllsMap?.art?.fields?.spots ?? [];
        if (name === 'idle' || name === 'victory') return host ? { x: host.x - R * 0.3, y: host.y - R * 0.5 } : null;
        if (name === 'train') return ghost ? { x: ghost.x, y: ghost.y - R * 0.4 } : null;
        if (name === 'build') return hero ? { x: hero.x - R * 1.0, y: hero.y - R * 0.3 } : null;
        if (name === 'farm' || name === 'harvest') return fields[0] ? { x: fields[0].x, y: fields[0].y - R * 0.3 } : hero;
        if (name === 'road') { const m = globalThis.__wyllsMap?.boardMemo?.marches?.[0], h = m?.hexes?.[Math.min(2, (m?.hexes?.length ?? 1) - 1)]; if (h) { const w = globalThis.__wyllsDemo.modules['../map.mjs'].project(h.q ?? h[0], h.r ?? h[1]); return { x: w.x, y: w.y - R * 0.5 }; } return hero; }
        if (name === 'villagers' || name === 'battle') return hero ? { x: hero.x, y: hero.y - R * 0.3 } : null;
        return ch ? { x: ch.x - R * 0.4, y: ch.y - R * 0.6 } : hero;
      }, [name]);
      // (a battle stages its own camera: the whole view, not the subject's crop)
      const crop0 = s.cropBox;
      if (name === 'battle') s.cropBox = { x: 0, y: 0, width: s.width, height: s.height };
      else if (at) await s.page.evaluate(([x, y, z]) => globalThis.__wyllsMap.setView({ x, y, zoom: z }, { ms: 0 }), [at.x, at.y, zoom]);
      await sleep(900);
      // (STAND-IN: the victory of a won battle is noted from the bus's battle record — tested in node; the sample has none,
      //  so the probe notes one on the tile of the viewer's first host at 0.2 s on the effects clock: marked in the index)
      if (stand) await s.page.evaluate(() => { const t = (globalThis.__wyllsMap?.art?.tokens ?? []).find(k => !k.character && k.own && Number.isInteger(k.tile)); if (t) globalThis.__wyllsCharMotion.victory({ p: t.p, q: t.q, tile: t.tile, faction: t.faction, at: 0.2 }); });
      for (const t of times) for (const on of [false, true]) {
        await s.page.evaluate(b => globalThis.__wyllsCharMotion.enable(b), on);
        await frozenShot(s, t, `${opt.out}/${name}-${tag}-t${t.toFixed(2)}-${on ? 'ON' : 'OFF'}.png`);
      }
      await release(s);
      if (opt.clips) {
        const fps = 15, n = Math.round(Number(opt['clip-secs']) * fps), t0 = name === 'victory' ? 0 : 0;
        for (const on of [false, true]) {
          const d = `${opt.out}/frames-${name}-${tag}-${on ? 'ON' : 'OFF'}`; mkdirSync(d, { recursive: true });
          await s.page.evaluate(b => globalThis.__wyllsCharMotion.enable(b), on);
          if (stand) await s.page.evaluate(() => { const t = (globalThis.__wyllsMap?.art?.tokens ?? []).find(k => !k.character && k.own && Number.isInteger(k.tile)); if (t) globalThis.__wyllsCharMotion.victory({ p: t.p, q: t.q, tile: t.tile, faction: t.faction, at: 0.8 }); });
          for (let i = 0; i < n; i++) {
            // (performance.now steps with the effects clock, so the map's own wall-time motion keeps time with it)
            await s.page.evaluate(([t]) => { globalThis.__cmHold = { p: 987654.321 + t * 1000 }; globalThis.__fx.seek(t); globalThis.__wyllsMap?.invalidate?.(); }, [t0 + i / fps]);
            await sleep(160);
            await s.page.screenshot({ clip: s.cropBox, path: `${d}/${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 88 });
          }
          await release(s);
        }
        if (opt.mp4) {
          // one comparison clip: OFF on the left, ON on the right, silent, 15 fps
          const L = `${opt.out}/frames-${name}-${tag}-OFF`, Rr = `${opt.out}/frames-${name}-${tag}-ON`, mp4 = `${opt.out}/${name}-${tag}-OFF-vs-ON.mp4`;
          try {
            execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${L}/%03d.jpg`, '-framerate', String(fps), '-i', `${Rr}/%03d.jpg`, '-filter_complex', '[0]scale=trunc(iw/4)*2:-2[a];[1]scale=trunc(iw/4)*2:-2[b];[a][b]hstack', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', mp4]);
            rmSync(L, { recursive: true, force: true }); rmSync(Rr, { recursive: true, force: true }); say(`clip ${mp4}`);
          } catch (e) { say(`ffmpeg: ${e.message}`); }
        }
      }
      s.cropBox = crop0;
      await s.page.evaluate(() => globalThis.__wyllsCharMotion.enable(true));
      const st = await s.page.evaluate(() => globalThis.__wyllsCharMotion.stats());
      say(`${tag} ${name}: ${JSON.stringify(st)}`);
    }
    check(s.problems.length === 0, `${tag}: no console / page / HTTP error (${s.problems.slice(0, 3).join(' | ')})`);
    await s.context.close();
  }
}

// ------------------------------------------------------------------ perf: the map's draw ms, ON vs OFF (same page: enable on/off)
async function perf() {
  const out = {};
  for (const size of opt.sizes.split(',')) {
    const s = await open(opt.dir, size, '&charmotion=on');
    await s.page.evaluate(() => { const P = globalThis.__wyllsDemo.modules['map/fmap.mjs'].FrontierMap.prototype, d = P.draw; globalThis.__cmDraw = []; P.draw = function (...a) { const t = performance.now(); const r = d.apply(this, a); globalThis.__cmDraw.push(performance.now() - t); return r; }; });
    await s.page.evaluate(n => globalThis.__fx.play(n.split(',')), opt.samples ?? 'athome');
    await sleep(1000);
    const sample = async () => s.page.evaluate(secs => new Promise(res => {
      globalThis.__cmDraw = []; const t0 = performance.now();
      const f = () => { globalThis.__wyllsMap.invalidate(); if (performance.now() - t0 < secs * 1000) requestAnimationFrame(f); else { const a = [...globalThis.__cmDraw].sort((x, y) => x - y); res({ n: a.length, p50: a[Math.floor(a.length * 0.5)], p95: a[Math.floor(a.length * 0.95)] }); } };
      requestAnimationFrame(f); }), 3);
    const pairs = [];
    for (let k = 0; k < Number(opt.runs); k++) {
      const r = {};
      for (const en of k % 2 ? [false, true] : [true, false]) { await s.page.evaluate(b => globalThis.__wyllsCharMotion.enable(b), en); await sleep(300); r[en ? 'on' : 'off'] = await sample(); }
      pairs.push(r);
    }
    const med = a => { const x = [...a].sort((p, q) => p - q); return x[Math.floor(x.length / 2)]; };
    const dp95 = med(pairs.map(p => p.on.p95 - p.off.p95));
    out[size] = { pairs, dp95 };
    say(`${size}: draw p95 on/off ${pairs.map(p => `${p.on.p95.toFixed(2)}/${p.off.p95.toFixed(2)}`).join(' ')} → median Δp95 ${dp95.toFixed(3)} ms; stats ${JSON.stringify(await s.page.evaluate(() => globalThis.__wyllsCharMotion.stats()))}`);
    check(dp95 <= 1.0, `${size}: ON adds ≤ 1 ms to the map draw's p95 (median Δ ${dp95.toFixed(3)} ms)`);
    await s.context.close();
  }
  if (opt.out) writeFileSync(`${opt.out}/perf-${opt.sizes.replace(/,/g, '_')}.json`, JSON.stringify(out, null, 1));
}

// ------------------------------------------------------------------ reduced motion / Effects off: the still figures
async function reduced() {
  // ONE page with the switch on; the motion taken away (enable(false)) is the OFF picture. A turn's toll (its banner and
  // ripple, every 12 s of the demo) is not a character's motion: a triple that straddles a toll is taken again (≤ 4 tries).
  for (const size of opt.sizes.split(',')) {
    for (const how of ['media', 'effects-off']) {
      const s = await open(opt.dir, size, '&charmotion=on');
      // (the map only: the crop's top band can hold a HUD banner that fades on its own clock)
      s.cropBox = { ...s.cropBox, y: s.cropBox.y + 60, height: s.cropBox.height - 60 };
      if (how === 'media') await s.page.emulateMedia({ reducedMotion: 'reduce' });
      else await s.page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; FS.ui = { ...(FS.ui ?? {}), effects: 'off' }; });
      await s.page.evaluate(n => globalThis.__fx.play(n.split(',')), opt.samples ?? 'athome');
      await sleep(900);
      let got = null;
      for (let k = 0; k < 4 && !got?.ok; k++) {
        const shot = async (t, on, tag) => { await s.page.evaluate(b => globalThis.__wyllsCharMotion.enable(b), on); const b = await frozenShot(s, t, opt.out ? `${opt.out}/reduced-${how}-${size}-${tag}.png` : null); await release(s); return sha(b); };
        const a = await shot(1.0, true, 'on-a'), b2 = await shot(2.7, true, 'on-b'), c = await shot(1.0, false, 'off-a');
        got = { a, b: b2, c, ok: a === b2 && a === c, tries: k + 1 };
      }
      check(got.a === got.b, `${size} ${how}: switch ON — two stills 1.7 s apart identical (${got.a}, ${got.b}; try ${got.tries})`);
      check(got.a === got.c, `${size} ${how}: switch ON = OFF (${got.a} vs ${got.c})`);
      check(s.problems.length === 0, `${size} ${how}: no console / page / HTTP error`);
      await s.context.close();
    }
  }
}

try {
  if (opt.out) mkdirSync(opt.out, { recursive: true });
  if (opt.mode === 'identity') await identity();
  else if (opt.mode === 'painters') await painters();
  else if (opt.mode === 'figures') await figures();
  else if (opt.mode === 'live') await live();
  else if (opt.mode === 'stills') await stills();
  else if (opt.mode === 'perf') await perf();
  else if (opt.mode === 'reduced') await reduced();
  else throw new Error(`unknown --mode ${opt.mode}`);
} finally { await browser.close(); }
say(fails.length ? `FAILED ${fails.length}: ${fails.join(' ; ')}` : 'all checks passed');
process.exitCode = fails.length ? 1 : 0;
if (!existsSync) process.exit(2);
