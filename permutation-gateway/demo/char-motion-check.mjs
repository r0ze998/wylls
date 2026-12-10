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
  dpr: { type: 'string' },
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
];async function stills() {
  if (!opt.out) throw new Error('--out DIR needed');
  mkdirSync(opt.out, { recursive: true });
  const only = opt.samples ? new Set(opt.samples.split(',')) : null;
  for (const size of opt.sizes.split(',')) {
    // ONE page with the switch on; OFF is the same page with the motion taken away (enable(false): the hook is null, the
    // painters' old path — the identity mode proves that path is main's), so both halves of a pair are the same frame
    const s = await open(opt.dir, size, '&charmotion=on&tileweather=off');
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
        return ch ? { x: ch.x - R * 0.4, y: ch.y - R * 0.6 } : hero;
      }, [name]);
      if (at) await s.page.evaluate(([x, y, z]) => globalThis.__wyllsMap.setView({ x, y, zoom: z }, { ms: 0 }), [at.x, at.y, zoom]);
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
    await s.page.evaluate(() => globalThis.__fx.play(['athome']));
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
  for (const size of opt.sizes.split(',')) {
    for (const how of ['media', 'effects-off']) {
      const shots = {};
      for (const sw of ['off', 'on']) {
        const s = await open(opt.dir, size, `&charmotion=${sw}`);
        if (how === 'media') await s.page.emulateMedia({ reducedMotion: 'reduce' });
        else await s.page.evaluate(() => { const FS = globalThis.__wyllsDemo.modules['fstate.mjs'].FS; FS.ui = { ...(FS.ui ?? {}), effects: 'off' }; });
        await s.page.evaluate(() => globalThis.__fx.play(['athome']));
        await sleep(900);
        const a = await frozenShot(s, 1.0, opt.out ? `${opt.out}/reduced-${how}-${size}-${sw}-a.png` : null); await release(s);
        const b = await frozenShot(s, 2.7, opt.out ? `${opt.out}/reduced-${how}-${size}-${sw}-b.png` : null); await release(s);
        shots[sw] = [sha(a), sha(b)];
        await s.context.close();
      }
      check(shots.on[0] === shots.on[1], `${size} ${how}: switch ON — two stills 1.7 s apart identical (${shots.on})`);
      check(shots.on[0] === shots.off[0], `${size} ${how}: switch ON = OFF (${shots.on[0]} vs ${shots.off[0]})`);
    }
  }
}

try {
  if (opt.out) mkdirSync(opt.out, { recursive: true });
  if (opt.mode === 'identity') await identity();
  else if (opt.mode === 'stills') await stills();
  else if (opt.mode === 'perf') await perf();
  else if (opt.mode === 'reduced') await reduced();
  else throw new Error(`unknown --mode ${opt.mode}`);
} finally { await browser.close(); }
say(fails.length ? `FAILED ${fails.length}: ${fails.join(' ; ')}` : 'all checks passed');
process.exitCode = fails.length ? 1 : 0;
if (!existsSync) process.exit(2);
