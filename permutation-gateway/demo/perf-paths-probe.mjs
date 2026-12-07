// perf-paths-probe (perf-pathfx, Q-PI-2 follow-up): a preload (`node --import ./perf-paths-probe.mjs smoke-science.mjs …`)
// for the demo's smoke-*.mjs plays. Every page: rAF deltas; the map's draws (count, ms, draws whose still layers were
// repainted) and who asked for those repaints (FrontierMap.invalidate callers, by stack); rAF and timer callbacks by
// function name (calls, sync ms). One jsonl row every 5 s to $PP_OUT. Optional: a CPU profile of $PP_PROF_S s at
// $PP_PROF_AT s ($PP_OUT.cpuprofile), a trace of $PP_TRACE_S s at $PP_TRACE_AT s (task ms per frame by thread and top
// events → $PP_OUT.trace.json), an extra init script $PP_INIT_FILE (ablation switches). Names need an unminified build
// (esbuild minify off + keepNames). The smokes' own launch is muted (scripts/browser/muted.mjs). Read-only on the game.
import { chromium } from 'playwright-core';
import { appendFileSync, writeFileSync } from 'node:fs';
const OUT = process.env.PP_OUT; if (!OUT) throw new Error('pperf: set PP_OUT');
const PROF_AT = Number(process.env.PP_PROF_AT ?? 0), PROF_S = Number(process.env.PP_PROF_S ?? 30);
const T0 = Date.now();
const INIT = `(() => {
  const S = globalThis.__pp = { rafBy: {}, timerBy: {}, d: [], draws: 0, drawMs: 0, timerMs: 0, timers: 0, rafCb: 0 };
  let last = 0; const tick = now => { if (last) S.d.push(now - last); last = now; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  const wrapT = name => { const o = globalThis[name]; globalThis[name] = function (fn, ...a) { if (typeof fn !== 'function') return o.call(this, fn, ...a); return o.call(this, function (...b) { const t = performance.now(); try { return fn.apply(this, b); } finally { const dt = performance.now() - t; S.timerMs += dt; S.timers++; const r = (S.timerBy[fn.name || 'anon'] ||= [0, 0]); r[0]++; r[1] += dt; } }, ...a); }; };
  wrapT('setInterval'); wrapT('setTimeout');
  const oraf = globalThis.requestAnimationFrame; globalThis.requestAnimationFrame = function (fn) { if (fn === tick) return oraf.call(this, fn); const k = fn.name || 'anon'; return oraf.call(this, function (t) { S.rafCb++; const t0 = performance.now(); try { return fn(t); } finally { const r = (S.rafBy[k] ||= [0, 0]); r[0]++; r[1] += performance.now() - t0; } }); };
  const hook = () => { const M = globalThis.__wyllsDemo?.modules?.['map/fmap.mjs']?.FrontierMap; if (!M) return setTimeout(hook, 200); const P = M.prototype, draw = P.draw; const inv = P.invalidate; S.inv = {}; P.invalidate = function (...a) { const st = String(new Error().stack).split(String.fromCharCode(10)).slice(2, 5).map(l => (l.trim().split(' ')[1] || '?')).join('<'); S.inv[st] = (S.inv[st] || 0) + 1; return inv.apply(this, a); }; let lastStamp = -1; S.full = 0; P.draw = function (...a) { if (this.stamp !== lastStamp) { lastStamp = this.stamp; S.full++; } const t = performance.now(); try { return draw.apply(this, a); } finally { S.drawMs += performance.now() - t; S.draws++; } }; };
  hook();
  globalThis.__ppTake = () => { const r = { d: S.d.splice(0), draws: S.draws, drawMs: S.drawMs, timerMs: S.timerMs, timers: S.timers, rafCb: S.rafCb, rafBy: (() => { const o = S.rafBy; S.rafBy = {}; return o; })(), timerBy: (() => { const o = S.timerBy; S.timerBy = {}; return o; })(), inv: (() => { const o = S.inv; S.inv = {}; return o; })(), full: (() => { const f = S.full; S.full = 0; return f; })(), fxCanvas: document.querySelector('#frontier-map')?.dataset?.fx ?? null }; S.draws = S.drawMs = S.timerMs = S.timers = S.rafCb = 0; return r; };
})();`;
const pages = new Set();
const EXTRA = process.env.PP_INIT_FILE ? (await import('node:fs')).readFileSync(process.env.PP_INIT_FILE, 'utf8') : null;
const watch = ctx => { if (EXTRA) ctx.addInitScript({ content: EXTRA }).catch(() => {}); ctx.addInitScript(INIT).catch(() => {}); ctx.on('page', p => { pages.add(p); p.on('close', () => pages.delete(p)); }); for (const p of ctx.pages()) pages.add(p); };
const wrapBrowser = b => { const nc = b.newContext.bind(b); b.newContext = async (...a) => { const c = await nc(...a); watch(c); return c; }; const np = b.newPage.bind(b); b.newPage = async (...a) => { const p = await np(...a); watch(p.context()); pages.add(p); return p; }; return b; };
const L = chromium.launch.bind(chromium); chromium.launch = async (...a) => wrapBrowser(await L(...a));
setInterval(async () => {
  for (const p of pages) {
    const r = await p.evaluate(() => globalThis.__ppTake?.() ?? null).catch(() => null);
    if (!r || r.d.length < 5) continue;
    const d = r.d, s = d.slice().sort((x, y) => x - y), sum = d.reduce((x, y) => x + y, 0), at = q => +s[Math.min(s.length - 1, Math.floor(s.length * q))].toFixed(1);
    appendFileSync(OUT, JSON.stringify({ t: Math.round((Date.now() - T0) / 1000), fps: +(d.length / (sum / 1000)).toFixed(1), p50: at(0.5), p95: at(0.95), n: d.length, draws: r.draws, drawMs: +r.drawMs.toFixed(0), timers: r.timers, timerMs: +r.timerMs.toFixed(0), rafCb: r.rafCb, fxc: r.fxCanvas, full: r.full, inv: r.inv, rafBy: r.rafBy, timerBy: r.timerBy }) + '\n');
  }
}, 5000).unref();
if (PROF_AT > 0) setTimeout(async () => {
  const p = [...pages][0]; if (!p) return;
  try {
    const s = await p.context().newCDPSession(p);
    await s.send('Profiler.enable'); await s.send('Profiler.setSamplingInterval', { interval: 500 }); await s.send('Profiler.start');
    await new Promise(r => setTimeout(r, PROF_S * 1000));
    const { profile } = await s.send('Profiler.stop');
    writeFileSync(OUT + '.cpuprofile', JSON.stringify(profile));
  } catch (e) { appendFileSync(OUT + '.err', String(e) + '\n'); }
}, PROF_AT * 1000).unref();
const TR_AT = Number(process.env.PP_TRACE_AT ?? 0), TR_S = Number(process.env.PP_TRACE_S ?? 20);
if (TR_AT > 0) setTimeout(async () => {
  const p = [...pages][0]; if (!p) return;
  try {
    const s = await p.context().newCDPSession(p), ev = [];
    s.on('Tracing.dataCollected', e => { for (const x of e.value) if ((x.ph === 'X' && x.dur) || x.ph === 'M') ev.push(x); });
    const f0 = await p.evaluate(() => globalThis.__pp.d.length + (globalThis.__ppFrames || 0)).catch(() => 0);
    await p.evaluate(() => { globalThis.__ppAll = 0; const t = () => { globalThis.__ppAll++; requestAnimationFrame(t); }; requestAnimationFrame(t); });
    await s.send('Tracing.start', { categories: 'toplevel,viz,cc,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' });
    await new Promise(r => setTimeout(r, TR_S * 1000));
    const frames = await p.evaluate(() => globalThis.__ppAll);
    const fin = new Promise(r => s.once('Tracing.tracingComplete', r)); await s.send('Tracing.end'); await fin;
    const names = {}; for (const e of ev) if (e.ph === 'M' && e.name === 'thread_name') names[`${e.pid}:${e.tid}`] = e.args.name;
    const busy = {}, top = {};
    for (const e of ev) { if (e.ph !== 'X') continue; const th = names[`${e.pid}:${e.tid}`] ?? '?'; if (e.name === 'ThreadControllerImpl::RunTask' || e.name === 'RunTask') busy[th] = (busy[th] ?? 0) + e.dur / 1000; if (/VizCompositor|CrRendererMain/.test(th)) { const k = th.slice(0, 6) + ' ' + e.name; top[k] = (top[k] ?? 0) + e.dur / 1000; } }
    const per = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +(v / frames).toFixed(2)]));
    writeFileSync(OUT + '.trace.json', JSON.stringify({ frames, secs: TR_S, busyPerFrame: per(Object.fromEntries(Object.entries(busy).filter(([k]) => /CrRendererMain|VizCompositor|^Compositor$/.test(k)))), topPerFrame: per(Object.fromEntries(Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 40))) }, null, 1));
  } catch (e) { appendFileSync(OUT + '.err', String(e) + '\n'); }
}, TR_AT * 1000).unref();
// the plot pick after Build (same adapter as path-integrate's fpsprobe.mjs; D-path-science-1)
const sleep = ms => new Promise(r => setTimeout(r, ms));
let patched = false;
const patchLocator = p => {
  if (patched) return; patched = true;
  const Lp = Object.getPrototypeOf(p.locator('body')); const click = Lp.click;
  Lp.click = async function (...a) {
    const r = await click.apply(this, a);
    if (/data-act="build"/.test(String(this))) {
      const pg = this.page();
      for (let i = 0; i < 20; i++) { const row = pg.locator('#hand-pop [data-act="plot-here"]').first(); if (await row.count().catch(() => 0)) { await sleep(600); await row.click({ timeout: 2000 }).catch(() => {}); break; } await sleep(150); }
    }
    return r;
  };
};
const origAdd = Set.prototype.add;
pages.add = function (p) { try { patchLocator(p); } catch {} return origAdd.call(this, p); };
